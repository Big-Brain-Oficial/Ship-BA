// Módulo D · Orquestador. Dueño: Integrante 4.
// Conecta los módulos con la máquina de estados: eventos entran, efectos salen.
// No conoce MediaPipe, ni el LLM, ni Jev: solo sus contratos.

import type {
  ConversationContext,
  DesktopClient,
  GestureSource,
  IntentGenerator,
  IntentOption,
  SpeechSynthesizer,
  Transcriber,
  UserProfile,
} from "../../contracts/index.ts";
import { initialState, reduce, type CoreEvent, type CoreState, type Effect, type ReducerContext } from "./state-machine.ts";

export interface OrchestratorDeps {
  gestures: GestureSource;
  transcriber: Transcriber;
  generator: IntentGenerator;
  tts: SpeechSynthesizer;
  desktop: DesktopClient | null;
  profile: UserProfile;
  quickHelp: IntentOption[];
  frequent: IntentOption[];
  pageSize?: number;
  resetAfterMs?: number;
  maxTurns?: number;
  actionsLimit?: number;
  now?: () => number;
  /** Demo solo de diálogo (VITE_SOLO_DIALOGO): arranca en Escuchando, sin Inicio ni Módulo 2. */
  soloDialog?: boolean;
  /** Frases locales para completar "otras" (solo diálogo). */
  localAnswers?: IntentOption[];
  /** Pausa o reanuda la escucha (parpadeo largo en Escuchando). Sin esto, el gesto no hace nada. */
  toggleListening?: () => void;
}

export interface LogEntry {
  at: number;
  kind: "event" | "effect" | "metric" | "error";
  text: string;
}

export interface Metrics {
  /** Fin de la pregunta → opciones en pantalla. */
  lastSuggestMs: number | null;
  /** Confirmación → fin de la voz. */
  lastSpeakMs: number | null;
  /** Palabras dichas por minuto en la última respuesta (desde el fin de la pregunta). */
  lastWpm: number | null;
}

export class Orchestrator {
  state: CoreState = initialState();
  readonly log: LogEntry[] = [];
  readonly metrics: Metrics = { lastSuggestMs: null, lastSpeakMs: null, lastWpm: null };
  /** Mientras la persona calibra, sus miradas no son órdenes: se descartan los gestos. */
  ignoreGestures = false;
  private listeners = new Set<(s: CoreState) => void>();
  private unsubs: (() => void)[] = [];
  private resetTimer: ReturnType<typeof setTimeout> | null = null;
  private questionAt = 0;
  private generateStartedAt = 0;
  private ctx: ReducerContext;
  private now: () => number;

  constructor(private deps: OrchestratorDeps) {
    this.now = deps.now ?? (() => Date.now());
    if (deps.soloDialog) this.state = initialState("conversation");
    let seq = 0;
    this.ctx = {
      now: this.now,
      newId: (p) => `${p}-${this.now().toString(36)}-${++seq}`,
      quickHelp: deps.quickHelp,
      frequent: deps.frequent,
      pageSize: deps.pageSize ?? 2,
      resetAfterMs: deps.resetAfterMs ?? 1500,
      maxTurns: deps.maxTurns ?? 6,
      desktopEnabled: deps.desktop !== null,
      soloDialog: deps.soloDialog ?? false,
      localAnswers: deps.localAnswers ?? [],
    };
  }

  async start(): Promise<void> {
    this.unsubs.push(
      this.deps.gestures.subscribe((e) => this.dispatch(e.type === "GESTURE" ? { type: "GESTURE", event: e } : { type: "TRACKING", event: e })),
      this.deps.transcriber.subscribe((text, final) => this.dispatch({ type: "TRANSCRIPT", text, final })),
    );
    await this.deps.gestures.start();
    this.deps.transcriber.start();
  }

  stop(): void {
    this.unsubs.forEach((u) => u());
    this.deps.gestures.stop();
    this.deps.transcriber.stop();
    if (this.resetTimer) clearTimeout(this.resetTimer);
  }

  subscribe(l: (s: CoreState) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  dispatch(ev: CoreEvent): void {
    if (this.ignoreGestures && ev.type === "GESTURE") return;
    if (ev.type === "TRANSCRIPT" && ev.final) this.questionAt = this.now();
    const { state, effects } = reduce(this.state, ev, this.ctx);
    const changed = state.phase !== this.state.phase;
    this.state = state;
    if (ev.type !== "TRANSCRIPT" || ev.final) this.record("event", describe(ev) + (changed ? ` → ${state.phase}` : ""));
    if (!["Completed", "Cancelled", "Error"].includes(state.phase) && this.resetTimer) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
    for (const l of this.listeners) l(state);
    for (const fx of effects) void this.run(fx);
  }

  private async run(fx: Effect): Promise<void> {
    if (fx.type !== "PREFETCH") this.record("effect", fx.type);
    const d = this.deps;
    try {
      switch (fx.type) {
        case "GENERATE": {
          this.generateStartedAt = this.now();
          const ctx: ConversationContext = {
            transcript: fx.transcript,
            turns: fx.turns,
            profile: d.profile,
            locale: "es-AR",
            localTime: new Date(this.now()).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }),
            rejected: fx.rejected,
          };
          const options = await d.generator.generate(ctx);
          this.metrics.lastSuggestMs = this.now() - (this.questionAt || this.generateStartedAt);
          this.record("metric", `pregunta → opciones: ${this.metrics.lastSuggestMs} ms`);
          this.dispatch({ type: "OPTIONS_READY", requestId: fx.requestId, options });
          return;
        }
        case "LOAD_ACTIONS": {
          if (!d.desktop) throw new Error("Módulo de escritorio apagado");
          const options = await d.desktop.listOptions(this.deps.actionsLimit ?? 4);
          this.dispatch({ type: "OPTIONS_READY", requestId: fx.requestId, options });
          return;
        }
        case "PREFETCH":
          d.tts.prefetch?.(fx.texts);
          return;
        case "SPEAK": {
          const t0 = this.now();
          await d.tts.speak(fx.text, { urgent: fx.urgent });
          this.metrics.lastSpeakMs = this.now() - t0;
          if (this.questionAt) {
            const minutes = (this.now() - this.questionAt) / 60000;
            const words = fx.text.split(/\s+/).filter(Boolean).length;
            this.metrics.lastWpm = Math.round(words / Math.max(minutes, 1 / 60));
            this.record("metric", `palabras por minuto: ${this.metrics.lastWpm}`);
            this.questionAt = 0; // solo cuenta la primera respuesta a cada pregunta
          }
          this.dispatch({ type: "SPEECH_DONE" });
          return;
        }
        case "CANCEL_SPEECH":
          d.tts.cancel();
          return;
        case "RUN_TASK":
          if (!d.desktop) throw new Error("Módulo de escritorio apagado");
          await d.desktop.run(fx.task, (event) => this.dispatch({ type: "EXECUTION", event }));
          return;
        case "PAUSE_TASK":
          await d.desktop?.pause(fx.taskId);
          return;
        case "RESUME_TASK":
          await d.desktop?.resume(fx.taskId);
          return;
        case "CANCEL_TASK":
          await d.desktop?.cancel(fx.taskId);
          return;
        case "TOGGLE_LISTENING":
          d.toggleListening?.();
          return;
        case "SCHEDULE_RESET":
          if (this.resetTimer) clearTimeout(this.resetTimer);
          this.resetTimer = setTimeout(() => {
            this.resetTimer = null;
            this.dispatch({ type: "RESET" });
          }, fx.ms);
          return;
      }
    } catch (err) {
      const message = (err as Error).message;
      this.record("error", `${fx.type}: ${message}`);
      if (fx.type === "GENERATE" || fx.type === "LOAD_ACTIONS") {
        this.dispatch({ type: "OPTIONS_FAILED", requestId: fx.requestId, message });
      }
      // Si la tarea ni siquiera arrancó (servidor caído), no quedarse trabado en Executing.
      if (fx.type === "RUN_TASK") {
        this.dispatch({
          type: "EXECUTION",
          event: { taskId: fx.task.taskId, status: "FAILED", progress: 0, message: "No pude hacerlo en la compu", error: { code: "OS_ERROR", message }, timestamp: this.now() },
        });
      }
    }
  }

  private record(kind: LogEntry["kind"], text: string): void {
    this.log.push({ at: this.now(), kind, text });
    if (this.log.length > 200) this.log.shift();
  }
}

function describe(ev: CoreEvent): string {
  switch (ev.type) {
    case "GESTURE":
      return `gesto ${ev.event.gesture} (${ev.event.source})`;
    case "TRACKING":
      return ev.event.status === "FACE_LOST" ? "cara perdida" : "cara encontrada";
    case "TRANSCRIPT":
      return `oído: "${ev.text}"`;
    case "OPTIONS_READY":
      return `${ev.options.length} opciones`;
    case "OPTIONS_FAILED":
      return `opciones fallaron: ${ev.message}`;
    case "EXECUTION":
      return `ejecución ${ev.event.status}: ${ev.event.message}`;
    case "PICK":
      return `elegido con ${ev.by}`;
    case "OPEN_MENU":
      return `menú ${ev.menu}`;
    default:
      return ev.type;
  }
}

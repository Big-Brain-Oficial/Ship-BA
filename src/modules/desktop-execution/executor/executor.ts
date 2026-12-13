// Módulo C · SOLO SERVIDOR · Ejecutor de tareas. Dueño: Integrante 3.
// Flujo: catálogo → filtro de seguridad (Jev) → cuenta regresiva → pasos con puntos de control → verificación → historial.
// Reglas duras: solo acciones del catálogo; pausa/cancelación respetadas entre pasos y después de cada consulta a Jev;
// límite de tiempo activo por tarea (las pausas no cuentan); nada sin tarea confirmada.

import type { DesktopTask, ExecutionErrorCode, ExecutionEvent, ExecutionStatus } from "../../../contracts/index.ts";
import { TERMINAL_STATUSES } from "../../../contracts/index.ts";
import { describeOperation, type DesktopAction, type DesktopOperation } from "../catalog.ts";
import type { DecisionProvider } from "../providers/decision-provider.ts";
import { COMMUNICATOR_TITLE, type DesktopAdapter } from "../adapters/desktop-adapter.ts";
import type { HistoryStore } from "./history-store.ts";
import { refine, scoresFromDecision } from "../refinement.ts";

export interface ExecutorDeps {
  catalog: readonly DesktopAction[];
  provider: DecisionProvider;
  adapter: DesktopAdapter;
  history: HistoryStore;
  enabled: boolean;
  minConfidence: number;
  /** Pausa entre pasos para que el progreso se vea en la demo. 0 en tests. */
  stepDelayMs?: number;
  /** Duración de cada número de la cuenta regresiva antes de abrir. Default 1 s. */
  countdownStepMs?: number;
  /** Tiempo activo máximo por tarea, sin contar pausas. Default 20 s. */
  maxTaskMs?: number;
  /** Pasos máximos de ejecución por tarea. Default 6. */
  maxSteps?: number;
  /** Cuánto esperar a que aparezca la ventana nueva. Default 5 s. */
  verifyTimeoutMs?: number;
  /** Cada cuánto mirar las ventanas mientras se verifica. Default 400 ms. */
  verifyPollMs?: number;
}

/** Segundos de aviso antes de abrir algo: da tiempo a cancelar con ↑. */
const COUNTDOWN_FROM = 2;

export const EXECUTOR_DEFAULTS = { countdownStepMs: 1_000, maxTaskMs: 20_000, maxSteps: 6, verifyTimeoutMs: 5_000, verifyPollMs: 400 };

class Cancelled extends Error {}
class TaskFailure extends Error {
  constructor(
    public code: ExecutionErrorCode,
    message: string,
  ) {
    super(message);
  }
}

interface TaskRecord {
  task: DesktopTask;
  events: ExecutionEvent[];
  listeners: Set<(e: ExecutionEvent) => void>;
  paused: boolean;
  cancelled: boolean;
  wake: (() => void) | null;
  startedAt: number;
  /** Se corre hacia adelante lo que dure cada pausa. */
  deadline: number;
  pausedAt: number | null;
  /** Lo que se eligió en la tarea (álbum), para que el visor del comunicador lo muestre. */
  selection?: TaskSelection;
}

export interface TaskSelection {
  kind: "album";
  /** null si no hubo confianza suficiente para elegir uno. */
  albumId: string | null;
  label: string;
  /** Quién decidió: Jev real o el mock de desarrollo. */
  provider: "jev" | "mock";
  confidence: number;
  /** Si Jev dudó: las 2 opciones más probables para que la persona oriente la decisión. */
  options?: { albumId: string; label: string; score: number }[];
  /** Cuántas alternativas más hay detrás de "otras". */
  remaining?: number;
}

type StepResult = { verified: boolean; detail?: string };

/** Qué se abre y cómo se verifica, ya decidido. */
interface OpenPlan {
  operation: string;
  open: () => Promise<void>;
  /** Texto que tiene que aparecer en el título de una ventana nueva. */
  verifyWord?: string;
  /** Carpetas: si el explorador reusa una ventana ya abierta, igual cuenta como verificada. */
  acceptExisting?: boolean;
  /** true si Jev decidió el destino: entonces sin Jev no se sigue. */
  decidedByProvider: boolean;
  /** Acciones triviales y reversibles: el filtro de Jev no aporta. */
  skipProvider?: boolean;
  /** Resultado fijo cuando no hay nada observable que verificar. */
  fixedResult?: StepResult;
  /** Verificación propia (reemplaza a la de ventanas/procesos). */
  verifyFn?: () => Promise<StepResult>;
  /** Después de verificar, devolver el foco al comunicador (lo abierto no necesita la ventana: audio). */
  returnToCommunicator?: boolean;
}

export class TaskExecutor {
  private tasks = new Map<string, TaskRecord>();
  constructor(private deps: ExecutorDeps) {}

  /** Arranca la tarea en segundo plano. Los eventos se guardan para quien se suscriba tarde (SSE). */
  start(task: DesktopTask): void {
    const now = Date.now();
    const rec: TaskRecord = {
      task,
      events: [],
      listeners: new Set(),
      paused: false,
      cancelled: false,
      wake: null,
      startedAt: now,
      deadline: now + (this.deps.maxTaskMs ?? EXECUTOR_DEFAULTS.maxTaskMs),
      pausedAt: null,
    };
    this.tasks.set(task.taskId, rec);
    void this.run(rec);
  }

  /** Repite los eventos ya emitidos y avisa los nuevos. */
  subscribe(taskId: string, listener: (e: ExecutionEvent) => void): () => void {
    const rec = this.tasks.get(taskId);
    if (!rec) return () => {};
    rec.events.forEach(listener);
    rec.listeners.add(listener);
    return () => rec.listeners.delete(listener);
  }

  /** Qué eligió la tarea (por ejemplo, el álbum). undefined si no eligió nada. */
  selection(taskId: string): TaskSelection | undefined {
    return this.tasks.get(taskId)?.selection;
  }

  status(taskId: string): ExecutionStatus | undefined {
    return this.tasks.get(taskId)?.events.at(-1)?.status;
  }

  pause(taskId: string): boolean {
    const rec = this.tasks.get(taskId);
    if (!rec || this.isDone(rec) || rec.paused) return false;
    rec.paused = true;
    rec.pausedAt = Date.now();
    this.emit(rec, { status: "PAUSED", message: "Pausado: se perdió la mirada o lo pidió la persona" });
    return true;
  }

  resume(taskId: string): boolean {
    const rec = this.tasks.get(taskId);
    if (!rec || this.isDone(rec) || !rec.paused) return false;
    rec.paused = false;
    if (rec.pausedAt !== null) rec.deadline += Date.now() - rec.pausedAt;
    rec.pausedAt = null;
    this.emit(rec, { status: "RUNNING", message: "Continúa" });
    rec.wake?.();
    return true;
  }

  cancel(taskId: string): boolean {
    const rec = this.tasks.get(taskId);
    if (!rec || this.isDone(rec)) return false;
    rec.cancelled = true;
    rec.wake?.();
    return true;
  }

  private async run(rec: TaskRecord): Promise<void> {
    const { task } = rec;
    const d = this.deps;
    this.emit(rec, { status: "QUEUED", message: "Tarea recibida" });
    try {
      if (!d.enabled) throw new TaskFailure("DISABLED", "El módulo de escritorio está apagado");

      // 1. La acción tiene que estar en el catálogo. Nadie elige otra en su lugar.
      const act = d.catalog.find((a) => a.id === task.actionId);
      if (!act) throw new TaskFailure("NOT_ALLOWED", "La acción no está en el catálogo permitido");
      this.emit(rec, { status: "PLANNING", message: "Preparando la acción", progress: 0.1 });

      // 2. Planear qué se abre. En "pick_folder": observar → Jev elige → validar contra lo observado.
      const plan =
        act.op.kind === "pick_folder" ? await this.planFolder(rec, act.op) : act.op.kind === "media_key" ? this.planMedia(act.op) : act.op.kind === "play_media" ? this.planPlay(act.op) : this.planDirect(act);
      const operation = plan.operation;

      // Foto de las ventanas antes de abrir: arranca en paralelo con Jev y se espera antes de abrir
      // (si terminara después, contaría la ventana nueva y la verificación fallaría).
      const windowsBeforeP = plan.verifyWord ? d.adapter.windowTitles().catch(() => [] as string[]) : Promise.resolve([] as string[]);

      // 3. Filtro de seguridad: el catálogo es la regla; Jev es una segunda opinión.
      const safetyQ = "La operación es local, acotada, reversible y coincide con el objetivo que la persona confirmó.";
      let pSafe: number | null = null;
      if (plan.skipProvider) {
        // Regla determinista: una tecla multimedia es local y se deshace con la misma tecla. No hace falta Jev.
        this.emit(rec, { status: "PLANNING", message: "Acción reversible del catálogo: no necesita a Jev", progress: 0.3 });
      } else try {
        pSafe = await this.ask(rec, () =>
          d.provider.yesNo({ goal: task.goal, operation, allowlisted: true, platform: d.adapter.platform }, safetyQ),
        );
      } catch (err) {
        // Si Jev no responde y la acción vino del catálogo, sigue: el catálogo es la regla dura.
        // Si Jev eligió el destino (álbum), no se adivina: falla.
        if (plan.decidedByProvider || !(err instanceof TaskFailure) || err.code !== "PROVIDER_ERROR") throw err;
      }
      await this.checkpoint(rec);
      if (plan.skipProvider) {
        // nada: ya se avisó arriba
      } else if (pSafe === null) {
        this.emit(rec, { status: "PLANNING", message: "Jev no respondió: sigo porque la acción está en el catálogo permitido", progress: 0.3 });
      } else {
        this.emit(rec, {
          status: "PLANNING",
          message: "Verificación de seguridad",
          progress: 0.3,
          decision: { provider: d.provider.kind, question: safetyQ, answer: pSafe >= d.minConfidence ? "sí" : "no", confidence: pSafe },
        });
        if (pSafe < d.minConfidence) throw new TaskFailure("UNSAFE", "La verificación de seguridad no aprobó la acción");
      }

      // 4. Ejecutar con puntos de control (pausa / cancelación / tiempo).
      const windowsBefore = await this.withDeadline(rec, windowsBeforeP);
      const steps: { operation: string; run: () => Promise<StepResult | void> }[] = [
        { operation, run: plan.open },
        { operation: "Verificar que quedó abierta", run: async () => this.verify(rec, act, plan, windowsBefore) },
      ];
      if (plan.returnToCommunicator) {
        steps.push({
          operation: "Volver al comunicador",
          run: async () => {
            const ok = await d.adapter.focusWindow(COMMUNICATOR_TITLE);
            // No pisa el resultado de la verificación: solo informa si no pudo volver.
            if (!ok) console.warn("[desktop] no pude volver a la ventana del comunicador");
          },
        });
      }
      const maxSteps = d.maxSteps ?? EXECUTOR_DEFAULTS.maxSteps;
      if (steps.length > maxSteps) throw new TaskFailure("NOT_ALLOWED", "La tarea supera el límite de pasos");

      // Cuenta regresiva solo si se abre algo: una tecla multimedia se deshace con la misma tecla.
      if (act.op.kind !== "media_key") {
        for (let n = COUNTDOWN_FROM; n > 0; n--) {
          await this.checkpoint(rec);
          this.emit(rec, { status: "RUNNING", message: `Abriendo en ${n}…`, progress: 0.35 });
          await sleep(d.countdownStepMs ?? EXECUTOR_DEFAULTS.countdownStepMs);
        }
      }

      let result: StepResult = { verified: true };
      for (const [i, step] of steps.entries()) {
        await this.checkpoint(rec);
        this.emit(rec, {
          status: "RUNNING",
          message: step.operation,
          progress: 0.4 + (0.6 * i) / steps.length,
          step: { index: i + 1, total: steps.length, operation: step.operation },
        });
        try {
          const r = await this.withDeadline(rec, step.run());
          if (r) result = r;
        } catch (err) {
          if (err instanceof TaskFailure || err instanceof Cancelled) throw err;
          throw new TaskFailure("OS_ERROR", (err as Error).message);
        }
        if (d.stepDelayMs) await sleep(d.stepDelayMs);
      }
      await this.checkpoint(rec);
      this.emit(rec, { status: "SUCCEEDED", message: `${act.label}: listo${d.adapter.dryRun ? " (simulado)" : ""}`, progress: 1, result });
      d.history.append({ actionId: act.id, at: Date.now(), outcome: "SUCCEEDED" });
    } catch (err) {
      if (err instanceof Cancelled) {
        this.emit(rec, { status: "CANCELLED", message: "Cancelado por la persona" });
        d.history.append({ actionId: task.actionId, at: Date.now(), outcome: "CANCELLED" });
      } else {
        const f = err instanceof TaskFailure ? err : new TaskFailure("PROVIDER_ERROR", (err as Error).message);
        this.emit(rec, { status: "FAILED", message: f.message, error: { code: f.code, message: f.message } });
        d.history.append({ actionId: task.actionId, at: Date.now(), outcome: "FAILED" });
      }
    }
  }

  private planMedia(op: Extract<DesktopOperation, { kind: "media_key" }>): OpenPlan {
    const a = this.deps.adapter;
    let before: string | undefined;
    const sent: StepResult = { verified: false, detail: "Tecla enviada; el sistema no informa el efecto" };
    return {
      operation: `Tecla multimedia: ${op.key}`,
      open: async () => {
        if (op.key === "play_pause") before = (await a.mediaState())?.status;
        await a.pressMediaKey(op.key);
      },
      decidedByProvider: false,
      skipProvider: true,
      // Pausar/reanudar se puede comprobar: el estado de Windows tiene que cambiar.
      verifyFn: async () => {
        if (op.key !== "play_pause" || !before) return sent;
        const limit = Date.now() + (this.deps.verifyTimeoutMs ?? EXECUTOR_DEFAULTS.verifyTimeoutMs);
        for (;;) {
          const now = (await a.mediaState())?.status;
          if (now && now !== before) return { verified: true, detail: now === "Paused" ? "En pausa" : "Sonando de nuevo" };
          if (Date.now() >= limit) return { verified: false, detail: "El sistema no informó el cambio" };
          await sleep(this.deps.verifyPollMs ?? EXECUTOR_DEFAULTS.verifyPollMs);
        }
      },
    };
  }

  /** Música local: reproducir, comprobar que suena de verdad y volver al comunicador. */
  private planPlay(op: Extract<DesktopOperation, { kind: "play_media" }>): OpenPlan {
    const a = this.deps.adapter;
    let before: { status: string; title: string } | null = null;
    return {
      operation: "Poner la música",
      open: async () => {
        before = await a.mediaState(); // foto previa: lo que ya sonaba no cuenta como éxito
        await a.playMedia(op.root, op.file);
      },
      decidedByProvider: false,
      returnToCommunicator: true,
      // Abrir el reproductor no es reproducir: se espera "Playing" Y que lo que suena sea una pista
      // de la carpeta configurada (si ya sonaba otra cosa, eso no cuenta como éxito).
      verifyFn: async () => {
        const tracks = new Set((await a.listTracks(op.root)).map((t) => t.toLowerCase()));
        const limit = Date.now() + (this.deps.verifyTimeoutMs ?? EXECUTOR_DEFAULTS.verifyTimeoutMs);
        for (;;) {
          const st = await a.mediaState();
          // Cuenta si es una pista de la carpeta, o si empezó a sonar algo distinto de lo que sonaba antes
          // (los MP3 con etiquetas informan el título de la etiqueta, no el nombre del archivo).
          const isOurs = st?.status === "Playing" && tracks.has(st.title.trim().toLowerCase());
          const isNew = st?.status === "Playing" && (!before || before.status !== "Playing" || before.title !== st.title);
          if (isOurs || isNew) return { verified: true, detail: `Sonando: ${st!.title || "música de la carpeta"}` };
          if (Date.now() >= limit) {
            if (st?.status === "Playing") return { verified: false, detail: `Suena algo, pero no se pudo confirmar que sea la música de la carpeta (${st.title || "sin título"})` };
            return { verified: false, detail: st ? `El reproductor quedó en ${st.status}` : "No se detectó reproducción" };
          }
          await sleep(this.deps.verifyPollMs ?? EXECUTOR_DEFAULTS.verifyPollMs);
        }
      },
    };
  }

  private planDirect(act: DesktopAction): OpenPlan {
    return { operation: describeOperation(act), open: () => this.deps.adapter.open(act.op), verifyWord: act.verifyWindow, decidedByProvider: false };
  }

  /** Observa los álbumes, le pregunta a Jev cuál y valida la respuesta contra lo observado. */
  private async planFolder(rec: TaskRecord, op: Extract<DesktopOperation, { kind: "pick_folder" }>): Promise<OpenPlan> {
    const d = this.deps;
    this.emit(rec, { status: "PLANNING", message: "Mirando qué álbumes hay", progress: 0.15 });
    let folders: string[];
    try {
      folders = await this.withDeadline(rec, d.adapter.listFolders(op.root));
    } catch (err) {
      if (err instanceof TaskFailure) throw err;
      throw new TaskFailure("OS_ERROR", `No pude leer los álbumes: ${(err as Error).message}`);
    }
    await this.checkpoint(rec);
    if (!folders.length) throw new TaskFailure("OS_ERROR", "No hay álbumes para mostrar");

    const criteria = Object.fromEntries(folders.map((f) => [f, humanize(f)]));
    const decision = await this.ask(rec, () => d.provider.choose({ goal: rec.task.goal }, op.question, criteria));
    await this.checkpoint(rec);
    this.emit(rec, {
      status: "PLANNING",
      message: `Álbum elegido: ${humanize(decision.answer)}`,
      progress: 0.25,
      decision: { provider: d.provider.kind, question: op.question, answer: humanize(decision.answer), confidence: decision.confidence },
    });
    if (!folders.includes(decision.answer)) throw new TaskFailure("NOT_ALLOWED", "Jev eligió algo que no está entre los álbumes");
    // Regla de refinamiento: decide solo si Jev está seguro y no hay empate; si no, ofrece 2 opciones.
    const r = refine(
      folders.map((f) => ({ id: f, label: humanize(f) })),
      scoresFromDecision(decision, folders),
      { minConfidence: d.minConfidence },
    );
    const confident = r.kind === "decided" && r.id === decision.answer;
    rec.selection = {
      kind: "album",
      albumId: confident ? decision.answer : null,
      label: confident ? humanize(decision.answer) : "todos los álbumes",
      provider: d.provider.kind,
      confidence: decision.confidence,
      ...(r.kind === "ask" ? { options: r.options.map((o) => ({ albumId: o.id, label: o.label, score: o.score })), remaining: r.remaining } : {}),
    };

    const rootName = op.root.split("/").filter(Boolean).at(-1) ?? op.root;
    if (op.mode === "viewer") {
      // Visor del comunicador: no se abre nada encima; el resultado dice qué álbum mostrar (GET /api/desktop/tasks/:id/selection).
      const chosen = confident ? decision.answer : null;
      return {
        operation: chosen ? `Preparar el álbum ${humanize(chosen)}` : "No estoy seguro de cuál: preparo todos los álbumes",
        open: async () => {},
        decidedByProvider: true,
        // Lo observable acá es la elección validada contra los álbumes existentes; mostrarla es del comunicador.
        fixedResult: { verified: true, detail: chosen ? `Álbum listo para ver: ${humanize(chosen)}` : `Álbumes listos para elegir: ${folders.length}` },
      };
    }
    if (!confident) {
      // No adivina un álbum: abre la carpeta con todos para que la persona vea las opciones.
      return {
        operation: "No estoy seguro de cuál: abro todos los álbumes",
        open: () => d.adapter.openFolder(op.root),
        verifyWord: rootName,
        acceptExisting: true,
        decidedByProvider: true,
      };
    }
    return {
      operation: `Abrir el álbum ${humanize(decision.answer)}`,
      open: () => d.adapter.openFolder(op.root, decision.answer),
      verifyWord: decision.answer,
      acceptExisting: true,
      decidedByProvider: true,
    };
  }

  /** Verifica el resultado observable: ventana nueva (URLs, carpetas) o proceso abierto (apps). */
  private async verify(rec: TaskRecord, action: DesktopAction, plan: OpenPlan, before: string[]): Promise<StepResult> {
    const d = this.deps;
    if (plan.verifyFn) return plan.verifyFn();
    if (plan.fixedResult) return plan.fixedResult;
    if (plan.verifyWord && !d.adapter.canReadWindows) {
      // Sin títulos de ventanas en este sistema: se mantiene el comportamiento previo, sin esperar.
      return { verified: true, detail: "Sin verificación de ventana en este sistema" };
    }
    if (plan.verifyWord) {
      const word = plan.verifyWord;
      const initial = countMatches(before, word);
      const limit = Date.now() + (d.verifyTimeoutMs ?? EXECUTOR_DEFAULTS.verifyTimeoutMs);
      for (;;) {
        const titles = await d.adapter.windowTitles();
        if (countMatches(titles, word) > initial) {
          return { verified: true, detail: `Ventana de ${word} abierta a los ${seconds(Date.now() - rec.startedAt)} s` };
        }
        if (Date.now() >= limit) {
          if (plan.acceptExisting && initial > 0 && countMatches(titles, word) > 0) {
            return { verified: true, detail: `La ventana de ${word} ya estaba abierta` };
          }
          return {
            verified: false,
            detail: titles.length ? `No apareció una ventana nueva de ${word}` : "No se pudieron leer las ventanas en este sistema",
          };
        }
        await sleep(d.verifyPollMs ?? EXECUTOR_DEFAULTS.verifyPollMs);
      }
    }
    const name = action.verifyProcess?.[d.adapter.platform as "darwin" | "win32" | "linux"];
    if (!name) return { verified: false, detail: "Sin forma de verificar esta acción en este sistema" };
    const apps = await d.adapter.runningApps();
    const found = apps.some((a) => a.toLowerCase().includes(name.toLowerCase()));
    return { verified: found, detail: found ? `${name} abierta` : `${name} no aparece entre las apps abiertas` };
  }

  /** Consulta al proveedor con el tiempo que le queda a la tarea. Errores del proveedor → PROVIDER_ERROR. */
  private async ask<T>(rec: TaskRecord, fn: () => Promise<T>): Promise<T> {
    try {
      return await this.withDeadline(rec, fn());
    } catch (err) {
      if (err instanceof TaskFailure) throw err;
      throw new TaskFailure("PROVIDER_ERROR", `Proveedor de decisiones: ${(err as Error).message}`);
    }
  }

  private withDeadline<T>(rec: TaskRecord, p: Promise<T>): Promise<T> {
    const ms = rec.deadline - Date.now();
    if (ms <= 0) return Promise.reject(timeoutFailure());
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(timeoutFailure()), ms);
    });
    return Promise.race([p, limit]).finally(() => clearTimeout(timer));
  }

  /** Espera mientras está pausada; corta si se canceló o se pasó del tiempo. */
  private async checkpoint(rec: TaskRecord): Promise<void> {
    while (rec.paused && !rec.cancelled) {
      await new Promise<void>((r) => (rec.wake = r));
      rec.wake = null;
    }
    if (rec.cancelled) throw new Cancelled();
    if (Date.now() > rec.deadline) throw timeoutFailure();
  }

  private isDone(rec: TaskRecord): boolean {
    const s = rec.events.at(-1)?.status;
    return s !== undefined && TERMINAL_STATUSES.includes(s);
  }

  private emit(rec: TaskRecord, partial: Partial<ExecutionEvent> & { status: ExecutionStatus; message: string }): void {
    const prev = rec.events.at(-1);
    const ev: ExecutionEvent = {
      taskId: rec.task.taskId,
      progress: partial.progress ?? prev?.progress ?? 0,
      timestamp: Date.now(),
      ...partial,
    };
    rec.events.push(ev);
    for (const l of rec.listeners) l(ev);
  }
}

const timeoutFailure = (): TaskFailure => new TaskFailure("TIMEOUT", "Tardó demasiado: la frené para que no quede colgada");

const humanize = (name: string): string => name.replace(/[-_]+/g, " ").trim();

export function countMatches(titles: readonly string[], word: string): number {
  const w = word.toLowerCase();
  return titles.filter((t) => t.toLowerCase().includes(w)).length;
}

const seconds = (ms: number): string => (ms / 1000).toFixed(1).replace(".", ",");
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

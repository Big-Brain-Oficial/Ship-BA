// MOCKS de desarrollo. Respetan los contratos reales. NUNCA presentarlos al jurado como capacidades reales:
// la interfaz muestra la etiqueta MOCK cuando alguno está activo.

import type {
  ConversationContext,
  DesktopClient,
  DesktopTask,
  EyeTrackingEvent,
  ExecutionEvent,
  Gesture,
  GestureSource,
  IntentGenerator,
  IntentOption,
  SpeechSynthesizer,
  Transcriber,
} from "../contracts/index.ts";
import { mockSuggest } from "../modules/communication/server/mock-llm.ts";
import { DESKTOP_CATALOG } from "../modules/desktop-execution/catalog.ts";

/** Gestos disparados a mano (tests, panel de pruebas). Funciona en Node. */
export class ScriptedGestureSource implements GestureSource {
  readonly kind = "mock" as const;
  private listeners = new Set<(e: EyeTrackingEvent) => void>();
  async start(): Promise<void> {}
  stop(): void {}
  subscribe(l: (e: EyeTrackingEvent) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  gesture(g: Gesture): void {
    this.emitRaw({ type: "GESTURE", gesture: g, timestamp: Date.now(), confidence: 1, source: "mock" });
  }
  face(present: boolean): void {
    this.emitRaw({ type: "TRACKING", status: present ? "FACE_FOUND" : "FACE_LOST", timestamp: Date.now() });
  }
  emitRaw(e: EyeTrackingEvent): void {
    for (const l of this.listeners) l(e);
  }
}

/** Transcriptor manual. */
export class ScriptedTranscriber implements Transcriber {
  readonly kind = "text" as const;
  private listeners = new Set<(t: string, f: boolean) => void>();
  start(): void {}
  stop(): void {}
  subscribe(l: (t: string, f: boolean) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  say(text: string): void {
    for (const l of this.listeners) l(text, true);
  }
}

/** Voz instantánea que guarda lo dicho. */
export class RecordingSpeechSynthesizer implements SpeechSynthesizer {
  readonly kind = "browser" as const;
  readonly spoken: { text: string; urgent: boolean }[] = [];
  constructor(private delayMs = 0) {}
  async speak(text: string, opts: { urgent?: boolean } = {}): Promise<void> {
    this.spoken.push({ text, urgent: Boolean(opts.urgent) });
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
  }
  cancel(): void {}
}

/** Generador local con las mismas reglas que el mock del servidor. */
export class MockIntentGenerator implements IntentGenerator {
  async generate(ctx: ConversationContext): Promise<IntentOption[]> {
    return mockSuggest(ctx).map((text, i) => ({
      id: `mock-${Date.now().toString(36)}-${i}`,
      kind: "SPEAK" as const,
      label: text,
      source: "llm" as const,
      payload: { text },
    }));
  }
}

/** Escritorio simulado en el navegador (sin servidor). */
export class MockDesktopClient implements DesktopClient {
  private cancelled = new Set<string>();
  private paused = new Set<string>();

  async listOptions(limit: number): Promise<IntentOption[]> {
    return DESKTOP_CATALOG.slice(0, limit).map((a) => ({
      id: `mock-act-${a.id}`,
      kind: "DESKTOP_ACTION" as const,
      label: a.label,
      source: "choice_engine" as const,
      payload: { actionId: a.id, goal: a.goal },
    }));
  }

  async run(task: DesktopTask, onEvent: (e: ExecutionEvent) => void): Promise<void> {
    const emit = (status: ExecutionEvent["status"], progress: number, message: string): void =>
      onEvent({ taskId: task.taskId, status, progress, message, timestamp: Date.now() });
    emit("PLANNING", 0.2, "Eligiendo la acción (simulado)");
    for (const [i, step] of ["Abrir (simulado)", "Verificar (simulado)"].entries()) {
      await new Promise((r) => setTimeout(r, 400));
      while (this.paused.has(task.taskId)) await new Promise((r) => setTimeout(r, 100));
      if (this.cancelled.has(task.taskId)) return emit("CANCELLED", 0.5, "Cancelado");
      emit("RUNNING", 0.4 + i * 0.3, step);
    }
    emit("SUCCEEDED", 1, "Listo (simulado)");
  }
  async pause(id: string): Promise<void> {
    this.paused.add(id);
  }
  async resume(id: string): Promise<void> {
    this.paused.delete(id);
  }
  async cancel(id: string): Promise<void> {
    this.cancelled.add(id);
    this.paused.delete(id);
  }
}

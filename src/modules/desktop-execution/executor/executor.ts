// Módulo C · SOLO SERVIDOR · Ejecutor de tareas. Dueño: Integrante 3.
// Flujo: catálogo → (Jev elige si hace falta) → filtro de seguridad (Jev) → pasos con puntos de control → historial.
// Reglas duras: solo acciones del catálogo; pausa/cancelación respetadas entre pasos; nada sin tarea confirmada.

import type { DesktopTask, ExecutionErrorCode, ExecutionEvent, ExecutionStatus } from "../../../contracts/index.ts";
import { TERMINAL_STATUSES } from "../../../contracts/index.ts";
import { describeOperation, type DesktopAction } from "../catalog.ts";
import type { DecisionProvider } from "../providers/decision-provider.ts";
import type { DesktopAdapter } from "../adapters/desktop-adapter.ts";
import type { HistoryStore } from "./history-store.ts";

export interface ExecutorDeps {
  catalog: readonly DesktopAction[];
  provider: DecisionProvider;
  adapter: DesktopAdapter;
  history: HistoryStore;
  enabled: boolean;
  minConfidence: number;
  /** Pausa entre pasos para que el progreso se vea en la demo. 0 en tests. */
  stepDelayMs?: number;
}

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
}

export class TaskExecutor {
  private tasks = new Map<string, TaskRecord>();
  constructor(private deps: ExecutorDeps) {}

  /** Arranca la tarea en segundo plano. Los eventos se guardan para quien se suscriba tarde (SSE). */
  start(task: DesktopTask): void {
    const rec: TaskRecord = { task, events: [], listeners: new Set(), paused: false, cancelled: false, wake: null };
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

  status(taskId: string): ExecutionStatus | undefined {
    return this.tasks.get(taskId)?.events.at(-1)?.status;
  }

  pause(taskId: string): boolean {
    const rec = this.tasks.get(taskId);
    if (!rec || this.isDone(rec) || rec.paused) return false;
    rec.paused = true;
    this.emit(rec, { status: "PAUSED", message: "Pausado: se perdió la mirada o lo pidió la persona" });
    return true;
  }

  resume(taskId: string): boolean {
    const rec = this.tasks.get(taskId);
    if (!rec || this.isDone(rec) || !rec.paused) return false;
    rec.paused = false;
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

      // 1. Resolver la acción: por id del catálogo, o que Jev la elija a partir del objetivo.
      this.emit(rec, { status: "PLANNING", message: "Eligiendo la acción", progress: 0.1 });
      let action = d.catalog.find((a) => a.id === task.actionId);
      if (!action) {
        const criteria = Object.fromEntries(d.catalog.map((a) => [a.id, a.goal]));
        const instructions = "¿Cuál de estas acciones cumple el objetivo de la persona?";
        const decision = await this.ask(() => d.provider.choose({ goal: task.goal }, instructions, criteria));
        this.emit(rec, {
          status: "PLANNING",
          message: `Acción elegida: ${decision.answer}`,
          progress: 0.2,
          decision: { provider: d.provider.kind, question: instructions, answer: decision.answer, confidence: decision.confidence },
        });
        if (decision.confidence < d.minConfidence) throw new TaskFailure("LOW_CONFIDENCE", "No estoy seguro de qué acción querés");
        action = d.catalog.find((a) => a.id === decision.answer);
      }
      if (!action) throw new TaskFailure("NOT_ALLOWED", "La acción no está en el catálogo permitido");

      // 2. Filtro de seguridad: el catálogo es la regla; Jev es una segunda opinión.
      const operation = describeOperation(action);
      const safetyQ = "La operación es local, acotada, reversible y coincide con el objetivo que la persona confirmó.";
      const pSafe = await this.ask(() =>
        d.provider.yesNo({ goal: task.goal, operation, allowlisted: true, platform: d.adapter.platform }, safetyQ),
      );
      this.emit(rec, {
        status: "PLANNING",
        message: "Verificación de seguridad",
        progress: 0.3,
        decision: { provider: d.provider.kind, question: safetyQ, answer: pSafe >= d.minConfidence ? "sí" : "no", confidence: pSafe },
      });
      if (pSafe < d.minConfidence) throw new TaskFailure("UNSAFE", "La verificación de seguridad no aprobó la acción");

      // 3. Ejecutar con puntos de control (pausa / cancelación).
      const steps: { operation: string; run: () => Promise<{ verified: boolean; detail?: string } | void> }[] = [
        { operation, run: () => d.adapter.open(action!.op) },
        {
          operation: "Verificar que quedó abierta",
          run: async () => {
            const name = action!.verifyProcess?.[d.adapter.platform as "darwin" | "win32" | "linux"];
            if (!name) return { verified: true, detail: "sin verificación de proceso (URL)" };
            const apps = await d.adapter.runningApps();
            const found = apps.some((a) => a.toLowerCase().includes(name.toLowerCase()));
            return { verified: found, detail: found ? `${name} abierta` : `${name} no aparece entre las apps abiertas` };
          },
        },
      ];

      let result: { verified: boolean; detail?: string } = { verified: true };
      for (const [i, step] of steps.entries()) {
        await this.checkpoint(rec);
        this.emit(rec, {
          status: "RUNNING",
          message: step.operation,
          progress: 0.4 + (0.6 * i) / steps.length,
          step: { index: i + 1, total: steps.length, operation: step.operation },
        });
        try {
          const r = await step.run();
          if (r) result = r;
        } catch (err) {
          throw new TaskFailure("OS_ERROR", (err as Error).message);
        }
        if (d.stepDelayMs) await sleep(d.stepDelayMs);
      }
      await this.checkpoint(rec);
      this.emit(rec, { status: "SUCCEEDED", message: `${action.label}: listo${d.adapter.dryRun ? " (simulado)" : ""}`, progress: 1, result });
      d.history.append({ actionId: action.id, at: Date.now(), outcome: "SUCCEEDED" });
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

  private async ask<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      throw new TaskFailure("PROVIDER_ERROR", `Proveedor de decisiones: ${(err as Error).message}`);
    }
  }

  /** Espera mientras está pausada; corta si se canceló. */
  private async checkpoint(rec: TaskRecord): Promise<void> {
    while (rec.paused && !rec.cancelled) {
      await new Promise<void>((r) => (rec.wake = r));
      rec.wake = null;
    }
    if (rec.cancelled) throw new Cancelled();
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

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

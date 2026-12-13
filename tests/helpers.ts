// Helpers de tests (solo Node).
import type { DesktopClient, DesktopTask, ExecutionEvent, IntentOption } from "../src/contracts/index.ts";
import { TERMINAL_STATUSES } from "../src/contracts/index.ts";
import { TaskExecutor } from "../src/modules/desktop-execution/executor/executor.ts";
import { DESKTOP_CATALOG } from "../src/modules/desktop-execution/catalog.ts";
import { rankActions } from "../src/modules/desktop-execution/choice-engine.ts";
import type { HistoryStore } from "../src/modules/desktop-execution/executor/history-store.ts";

/** Cliente de escritorio que usa el ejecutor real en el mismo proceso (sin HTTP). */
export class InProcessDesktopClient implements DesktopClient {
  constructor(
    public executor: TaskExecutor,
    private history: HistoryStore,
  ) {}
  async listOptions(limit: number): Promise<IntentOption[]> {
    return rankActions(DESKTOP_CATALOG, this.history.read(), Date.now())
      .slice(0, limit)
      .map((r) => ({
        id: `act-${r.action.id}`,
        kind: "DESKTOP_ACTION" as const,
        label: r.action.label,
        source: "choice_engine" as const,
        score: r.score,
        payload: { actionId: r.action.id, goal: r.action.goal },
      }));
  }
  run(task: DesktopTask, onEvent: (e: ExecutionEvent) => void): Promise<void> {
    return new Promise((resolve) => {
      this.executor.start(task);
      const off = this.executor.subscribe(task.taskId, (e) => {
        onEvent(e);
        if (TERMINAL_STATUSES.includes(e.status)) {
          queueMicrotask(() => off());
          resolve();
        }
      });
    });
  }
  async pause(id: string): Promise<void> {
    this.executor.pause(id);
  }
  async resume(id: string): Promise<void> {
    this.executor.resume(id);
  }
  async cancel(id: string): Promise<void> {
    this.executor.cancel(id);
  }
}

export const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function waitFor(cond: () => boolean, timeoutMs = 15_000): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > timeoutMs) throw new Error("waitFor: timeout");
    await tick(5);
  }
}

// Módulo C · Cliente del navegador (el core lo usa). Dueño: Integrante 3.
// HTTP para comandos + SSE para el progreso.

import type {
  ActionOptionsResponse,
  DesktopClient,
  DesktopTask,
  ExecutionEvent,
  IntentOption,
} from "../../contracts/index.ts";
import { TERMINAL_STATUSES } from "../../contracts/index.ts";

export class HttpDesktopClient implements DesktopClient {
  lastRanking: ActionOptionsResponse["ranking"] = [];

  constructor(private apiBase = "") {}

  async listOptions(limit: number): Promise<IntentOption[]> {
    const res = await fetch(`${this.apiBase}/api/actions/options?limit=${limit}`);
    if (!res.ok) throw new Error(`actions/options ${res.status}`);
    const data = (await res.json()) as ActionOptionsResponse;
    this.lastRanking = data.ranking;
    return data.options;
  }

  async run(task: DesktopTask, onEvent: (e: ExecutionEvent) => void): Promise<void> {
    const res = await fetch(`${this.apiBase}/api/desktop/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(task),
    });
    if (!res.ok) throw new Error(`desktop/tasks ${res.status}`);
    await new Promise<void>((resolve) => {
      const es = new EventSource(`${this.apiBase}/api/desktop/tasks/${task.taskId}/events`);
      es.onmessage = (msg) => {
        const ev = JSON.parse(msg.data as string) as ExecutionEvent;
        onEvent(ev);
        if (TERMINAL_STATUSES.includes(ev.status)) {
          es.close();
          resolve();
        }
      };
      es.onerror = () => {
        es.close();
        onEvent({
          taskId: task.taskId,
          status: "FAILED",
          progress: 0,
          message: "Se perdió la conexión con el servidor local",
          error: { code: "PROVIDER_ERROR", message: "SSE cerrado" },
          timestamp: Date.now(),
        });
        resolve();
      };
    });
  }

  pause(taskId: string): Promise<void> {
    return this.post(taskId, "pause");
  }
  resume(taskId: string): Promise<void> {
    return this.post(taskId, "resume");
  }
  cancel(taskId: string): Promise<void> {
    return this.post(taskId, "cancel");
  }

  private async post(taskId: string, verb: string): Promise<void> {
    await fetch(`${this.apiBase}/api/desktop/tasks/${taskId}/${verb}`, { method: "POST" });
  }
}

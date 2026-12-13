// Módulo D · "Dejar de escuchar / Volver a escuchar" como una opción más de "Usar mi compu".
// La persona prende y apaga el micrófono sola, con la mirada y confirmando con parpadeo largo.
// Se resuelve acá, en el navegador: no pasa por el servidor ni usa red.
import type { DesktopClient, DesktopTask, ExecutionEvent, IntentOption } from "../../contracts/index.ts";

export const LISTENING_ACTION = "listening-toggle";

export interface ListeningSwitch {
  isMuted(): boolean;
  setMuted(muted: boolean): void;
}

/** Cliente de escritorio con la opción de escucha en segundo lugar (primera página, a la derecha). */
export function withListeningAction(inner: DesktopClient, mic: ListeningSwitch): DesktopClient {
  return {
    async listOptions(limit: number): Promise<IntentOption[]> {
      const options = await inner.listOptions(limit);
      const label = mic.isMuted() ? "Volver a escuchar" : "Dejar de escuchar";
      const own: IntentOption = {
        id: `act-${LISTENING_ACTION}-${Date.now().toString(36)}`,
        kind: "DESKTOP_ACTION",
        label,
        source: "frequent",
        payload: { actionId: LISTENING_ACTION, goal: label },
      };
      return [...options.slice(0, 1), own, ...options.slice(1)];
    },
    async run(task: DesktopTask, onEvent: (e: ExecutionEvent) => void): Promise<void> {
      if (task.actionId !== LISTENING_ACTION) return inner.run(task, onEvent);
      const mute = !mic.isMuted();
      mic.setMuted(mute);
      onEvent({
        taskId: task.taskId,
        status: "SUCCEEDED",
        progress: 1,
        message: mute ? "Ya no escucho. Con un parpadeo largo vuelvo a escuchar." : "Estoy escuchando de nuevo.",
        result: { verified: true },
        timestamp: Date.now(),
      });
    },
    pause: (id) => inner.pause(id),
    resume: (id) => inner.resume(id),
    cancel: (id) => inner.cancel(id),
  };
}

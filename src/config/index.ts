// Configuración del frontend. Solo variables VITE_* (Vite las expone al navegador).
// Las claves NUNCA van acá: viven en el servidor (.env sin prefijo VITE_).

type Env = Record<string, string | undefined>;
const env: Env = ((import.meta as unknown as { env?: Env }).env ?? {}) as Env;

export const config = {
  gestureSource: (env.VITE_GESTURE_SOURCE ?? "keyboard") as "keyboard" | "mediapipe",
  transcriber: (env.VITE_TRANSCRIBER ?? "text") as "text" | "webspeech",
  /**
   * El parpadeo largo en Escuchando pausa el micrófono. Apagado: es el mismo gesto que confirma,
   * y un parpadeo de más dejaría a la app sin escuchar. Reanudar con parpadeo largo anda siempre.
   */
  blinkPause: env.VITE_BLINK_PAUSE === "true",
  /** Demo solo de diálogo: abre en Escuchando; Inicio y Módulo 2 quedan ocultos (el código sigue). */
  soloDialog: env.VITE_SOLO_DIALOGO !== "false",
  showHarness: (env.VITE_SHOW_HARNESS ?? "true") !== "false",
  apiBase: env.VITE_API_BASE ?? "",
  /** Opciones visibles a la vez (izquierda y derecha). */
  pageSize: 2,
  /** Si el LLM tarda más, se muestran respuestas fijas. El servidor corta 500 ms antes (LLM_TIMEOUT_MS). */
  suggestTimeoutMs: 4000,
  /** Tras Completed / Cancelled vuelve a Listening. */
  resetAfterMs: 1500,
  maxTurns: 6,
} as const;

export type AppConfig = typeof config;

// CONTRATO HTTP entre el navegador y el servidor local (server/). CONGELADO.
// El servidor existe porque: (1) las claves no pueden vivir en el navegador,
// (2) abrir aplicaciones requiere un proceso local.

import type { ConversationContext } from "./conversation.ts";
import type { IntentOption } from "./intents.ts";
import type { DesktopTask } from "./execution.ts";

export const API = {
  health: "GET /api/health",
  suggest: "POST /api/suggest",
  speak: "POST /api/speak",
  actionOptions: "GET /api/actions/options?limit=N",
  createTask: "POST /api/desktop/tasks",
  taskEvents: "GET /api/desktop/tasks/:id/events (SSE, data = ExecutionEvent)",
  pause: "POST /api/desktop/tasks/:id/pause",
  resume: "POST /api/desktop/tasks/:id/resume",
  cancel: "POST /api/desktop/tasks/:id/cancel",
} as const;

export interface HealthResponse {
  ok: true;
  platform: string;
  providers: {
    llm: "mock" | "openai";
    tts: "browser" | "elevenlabs";
    decision: "mock" | "jev";
    desktop: "enabled" | "dry_run" | "disabled";
  };
}

export type SuggestRequest = ConversationContext;
export interface SuggestResponse {
  options: IntentOption[];
  provider: "mock" | "openai" | "fallback";
  latencyMs: number;
}

export interface SpeakRequest {
  text: string;
}
// 200 audio/mpeg | 501 si TTS_PROVIDER != elevenlabs (el navegador usa su voz).

export interface ActionOptionsResponse {
  options: IntentOption[];
  /** Por qué se eligieron: útil para el panel de pruebas. */
  ranking: { actionId: string; score: number; reasons: string[] }[];
}

export type CreateTaskRequest = DesktopTask;
export interface CreateTaskResponse {
  taskId: string;
}

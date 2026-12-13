// Módulo B · SOLO SERVIDOR · Dueño: Integrante 2.
// Cliente para cualquier API compatible con /chat/completions (OpenAI, OpenRouter, Groq, Gemini...).
// Sin SDK: un fetch. Si falla o tarda, el route devuelve respuestas fijas.

import type { ConversationContext } from "../../../contracts/index.ts";
import { buildMessages, parseOptions, sanitizeOptions } from "./prompt.ts";
import { mockSuggest } from "./mock-llm.ts";

export interface LlmConfig {
  provider: "mock" | "openai";
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
}

export interface SuggestResult {
  texts: string[];
  provider: "mock" | "openai";
}

/**
 * Margen para que el servidor conteste (con respaldo) antes de que el navegador corte.
 * El navegador espera config.suggestTimeoutMs (3000 ms); si el servidor esperara lo mismo,
 * su respaldo nunca llegaría.
 */
export const SERVER_MARGIN_MS = 500;
const MIN_BUDGET_MS = 800;

/**
 * Parámetros opcionales que algunos proveedores rechazan con 400.
 * Si uno falla, se recuerda y no se vuelve a mandar en esta ejecución del servidor.
 */
const OPTIONAL_PARAMS = ["response_format", "temperature", "max_tokens"] as const;
type OptionalParam = (typeof OPTIONAL_PARAMS)[number];
const unsupported = new Set<OptionalParam>();

/** Solo para tests. */
export function resetUnsupportedParams(): void {
  unsupported.clear();
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly reason: "timeout" | "http" | "bad_output" | "network",
  ) {
    super(message);
  }
}

export function buildBody(ctx: ConversationContext, model: string): Record<string, unknown> {
  const body: Record<string, unknown> = { model, messages: buildMessages(ctx) };
  if (!unsupported.has("temperature")) body.temperature = 0.7;
  if (!unsupported.has("max_tokens")) body.max_tokens = 200;
  if (!unsupported.has("response_format")) body.response_format = { type: "json_object" };
  return body;
}

/** Detecta qué parámetro opcional rechazó el proveedor, mirando el texto del error. */
export function rejectedParam(status: number, errorText: string): OptionalParam | null {
  if (status !== 400 && status !== 422) return null;
  return OPTIONAL_PARAMS.find((p) => !unsupported.has(p) && errorText.includes(p)) ?? null;
}

export async function suggestTexts(
  ctx: ConversationContext,
  cfg: LlmConfig,
  fetchFn: typeof fetch = fetch,
): Promise<SuggestResult> {
  if (cfg.provider !== "openai" || !cfg.apiKey || !cfg.model) {
    return { texts: mockSuggest(ctx), provider: "mock" };
  }
  const budget = Math.max(MIN_BUDGET_MS, cfg.timeoutMs - SERVER_MARGIN_MS);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), budget);
  const url = `${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`;
  try {
    // Como mucho 2 intentos: el segundo solo si el proveedor rechazó un parámetro opcional.
    for (let attempt = 0; attempt < 2; attempt++) {
      let res: Response;
      try {
        res = await fetchFn(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
          body: JSON.stringify(buildBody(ctx, cfg.model)),
          signal: ctrl.signal,
        });
      } catch (err) {
        if (ctrl.signal.aborted) throw new LlmError(`sin respuesta en ${budget} ms`, "timeout");
        throw new LlmError(`red: ${(err as Error).message}`, "network");
      }
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const param = rejectedParam(res.status, text);
        if (param && attempt === 0) {
          unsupported.add(param);
          console.warn(`[suggest] el proveedor no acepta "${param}": reintento sin ese parámetro`);
          continue;
        }
        throw new LlmError(`HTTP ${res.status}: ${text.slice(0, 300)}`, "http");
      }
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const raw = data.choices?.[0]?.message?.content ?? "";
      const { texts, valid } = sanitizeOptions(parseOptions(raw), ctx.rejected);
      if (valid < 2) throw new LlmError(`menos de 2 opciones válidas: ${raw.slice(0, 200)}`, "bad_output");
      return { texts, provider: "openai" };
    }
    throw new LlmError("el proveedor rechazó la configuración", "http");
  } finally {
    clearTimeout(timer);
  }
}

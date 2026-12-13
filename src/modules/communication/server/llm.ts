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
  /** Si el principal está saturado (503), sin cupo (429) o tarda, se prueba una vez con este. Vacío = sin respaldo. */
  fallbackModel?: string;
  timeoutMs: number;
}

export interface SuggestResult {
  texts: string[];
  provider: "mock" | "openai";
  /** Modelo que contestó, para el log. */
  model?: string;
}

/**
 * Margen para que el servidor conteste (con respaldo) antes de que el navegador corte.
 * El navegador espera config.suggestTimeoutMs (4000 ms); si el servidor esperara lo mismo,
 * su respaldo nunca llegaría.
 */
export const SERVER_MARGIN_MS = 500;
const MIN_BUDGET_MS = 800;
/** Si a esta altura el principal no contestó, arranca también el respaldo y gana el primero. */
export const BACKUP_AFTER_MS = 1800;
/** Si el total es corto, el respaldo arranca antes: a esta parte del total. */
const BACKUP_AFTER_SHARE = 0.5;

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
    readonly status = 0,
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

/** Saturado (503) o sin cupo (429): otro modelo puede contestar. Con los demás errores no ayuda. */
const overloaded = (err: unknown): boolean => err instanceof LlmError && (err.status === 503 || err.status === 429);

export async function suggestTexts(
  ctx: ConversationContext,
  cfg: LlmConfig,
  fetchFn: typeof fetch = fetch,
): Promise<SuggestResult> {
  if (cfg.provider !== "openai" || !cfg.apiKey || !cfg.model) {
    return { texts: mockSuggest(ctx), provider: "mock" };
  }

  // Un solo límite de tiempo para los dos modelos.
  const budget = Math.max(MIN_BUDGET_MS, cfg.timeoutMs - SERVER_MARGIN_MS);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), budget);
  const ask = async (model: string): Promise<SuggestResult> => {
    try {
      return { texts: await askModel(ctx, cfg, model, ctrl.signal, fetchFn), provider: "openai", model };
    } catch (err) {
      if (err instanceof LlmError) throw err;
      if (ctrl.signal.aborted) throw new LlmError(`${model} sin respuesta en ${budget} ms`, "timeout");
      throw new LlmError(`red: ${(err as Error).message}`, "network");
    }
  };
  try {
    const primary = ask(cfg.model);
    const backup = cfg.fallbackModel;
    if (!backup || backup === cfg.model) return await primary;

    // El respaldo entra si el principal está saturado o tarda. No se corta al principal: puede estar por contestar.
    const why = await new Promise<string | null>((resolve) => {
      const slow = setTimeout(() => resolve("tarda"), Math.min(BACKUP_AFTER_MS, budget * BACKUP_AFTER_SHARE));
      const done = (reason: string | null) => {
        clearTimeout(slow);
        resolve(reason);
      };
      primary.then(() => done(null), (err: unknown) => done(overloaded(err) ? `devolvió ${(err as LlmError).status}` : null));
    });
    if (why === null) return await primary;
    console.warn(`[suggest] ${cfg.model} ${why}: pruebo con ${backup}`);
    return await Promise.any([primary, ask(backup)]).catch((err: AggregateError) => {
      throw err.errors.at(-1);
    });
  } finally {
    clearTimeout(timer);
    ctrl.abort(); // el que perdió la carrera no sigue gastando
  }
}

/** Le pide las opciones a un modelo. */
async function askModel(ctx: ConversationContext, cfg: LlmConfig, model: string, signal: AbortSignal, fetchFn: typeof fetch): Promise<string[]> {
  const url = `${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`;
  // Como mucho 2 intentos: el segundo solo si el proveedor rechazó un parámetro opcional.
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetchFn(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(buildBody(ctx, model)),
      signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const param = rejectedParam(res.status, text);
      if (param && attempt === 0) {
        unsupported.add(param);
        console.warn(`[suggest] el proveedor no acepta "${param}": reintento sin ese parámetro`);
        continue;
      }
      throw new LlmError(`${model} HTTP ${res.status}: ${text.slice(0, 300)}`, "http", res.status);
    }

    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = data.choices?.[0]?.message?.content ?? "";
    const { texts, valid } = sanitizeOptions(parseOptions(raw), ctx.rejected);
    if (valid < 2) throw new LlmError(`menos de 2 opciones válidas: ${raw.slice(0, 200)}`, "bad_output");
    return texts;
  }
  throw new LlmError("el proveedor rechazó la configuración", "http");
}

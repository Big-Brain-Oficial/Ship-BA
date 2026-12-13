// Módulo B · SOLO SERVIDOR · Dueño: Integrante 2.
// Cliente para cualquier API compatible con /chat/completions (OpenAI, OpenRouter, Groq...).
// Sin SDK: un fetch. Si falla o tarda, el route devuelve respuestas fijas.

import type { ConversationContext } from "../../../contracts/index.ts";
import { buildMessages, parseOptions } from "./prompt.ts";
import { mockSuggest } from "./mock-llm.ts";

export interface LlmConfig {
  provider: "mock" | "openai";
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
}

export async function suggestTexts(ctx: ConversationContext, cfg: LlmConfig): Promise<{ texts: string[]; provider: "mock" | "openai" }> {
  if (cfg.provider !== "openai" || !cfg.apiKey || !cfg.model) {
    return { texts: mockSuggest(ctx), provider: "mock" };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs);
  try {
    const res = await fetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model: cfg.model,
        messages: buildMessages(ctx),
        temperature: 0.7,
        max_tokens: 200,
        response_format: { type: "json_object" },
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const texts = parseOptions(data.choices?.[0]?.message?.content ?? "");
    if (texts.length < 2) throw new Error("LLM devolvió menos de 2 opciones");
    return { texts, provider: "openai" };
  } finally {
    clearTimeout(timer);
  }
}

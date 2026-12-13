// Módulo B · Cliente del navegador para /api/suggest. Dueño: Integrante 2.
// Si el servidor tarda más que el límite o falla, devuelve respuestas fijas.

import type { ConversationContext, IntentGenerator, IntentOption, SuggestResponse } from "../../contracts/index.ts";
import { FALLBACK_ANSWERS } from "./phrases.ts";

export class HttpIntentGenerator implements IntentGenerator {
  lastProvider: SuggestResponse["provider"] = "fallback";
  lastLatencyMs = 0;

  constructor(
    private apiBase = "",
    private timeoutMs = 4000,
  ) {}

  async generate(ctx: ConversationContext): Promise<IntentOption[]> {
    const started = performance.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.apiBase}/api/suggest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ctx),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as SuggestResponse;
      this.lastProvider = data.provider;
      return data.options.length ? data.options : FALLBACK_ANSWERS;
    } catch (err) {
      console.warn("[communication] /api/suggest falló, uso respuestas fijas", err);
      this.lastProvider = "fallback";
      return FALLBACK_ANSWERS;
    } finally {
      clearTimeout(timer);
      this.lastLatencyMs = Math.round(performance.now() - started);
    }
  }
}

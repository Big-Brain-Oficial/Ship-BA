// Módulo C · MOCK de desarrollo. NO mostrar al jurado como Jev.
// Determinista: elige por coincidencia de palabras y aprueba todo lo del catálogo.

import type { ChoiceDecision, DecisionProvider } from "./decision-provider.ts";

export class MockDecisionProvider implements DecisionProvider {
  readonly kind = "mock" as const;
  constructor(private opts: { confidence?: number; safe?: number } = {}) {}

  async choose(state: unknown, _instructions: string, criteria: Record<string, string>): Promise<ChoiceDecision> {
    const text = JSON.stringify(state).toLowerCase();
    const keys = Object.keys(criteria);
    const scored = keys.map((k) => {
      const words = `${k} ${criteria[k]}`.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
      return { k, hits: words.filter((w) => text.includes(w)).length };
    });
    scored.sort((a, b) => b.hits - a.hits);
    const total = scored.reduce((s, x) => s + x.hits + 1, 0);
    const probabilities = Object.fromEntries(scored.map((x) => [x.k, (x.hits + 1) / total]));
    const best = scored[0]?.k ?? "";
    return { answer: best, confidence: this.opts.confidence ?? 0.9, probabilities };
  }

  async yesNo(): Promise<number> {
    return this.opts.safe ?? 0.97;
  }
}

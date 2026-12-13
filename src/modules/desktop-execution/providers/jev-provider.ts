// Módulo C · SOLO SERVIDOR · Proveedor real: Jev (TypeSafe System One). Dueño: Integrante 3.
// API: POST {base}/v1/systemone  · Authorization: Bearer TYPESAFE_API_KEY
// Body: { model, state, questions: { <nombre>: { type: "choice"|"noul"|"score", instructions, criteria? } } }
// Respuesta: { model, answers: { <nombre>: { type, choice, confidence, probabilities } | { type, noul } }, usage }
// Docs: https://docs.typesafe.ai/api/  (la clave nunca va al navegador)
//
// TODO(Integrante 3):
//  - [ ] Probar con la clave real y medir latencia (anunciada ~100 ms).
//  - [ ] (P2) Mandar captura de pantalla como asset para verificar el resultado (header TypeSafe-Danger-Zone-Images).

import type { ChoiceDecision, DecisionProvider } from "./decision-provider.ts";

interface JevConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
}

type JevQuestion =
  | { type: "choice"; instructions: string; criteria: Record<string, string> }
  | { type: "noul"; instructions: string };

interface JevResponse {
  model: string;
  answers: Record<
    string,
    { type: "choice"; choice: string; confidence: number; probabilities: Record<string, number> } | { type: "noul"; noul: number }
  >;
  usage?: { input_tokens: number; output_tokens: number };
}

export class JevDecisionProvider implements DecisionProvider {
  readonly kind = "jev" as const;
  constructor(private cfg: JevConfig) {
    if (!cfg.apiKey) throw new Error("Falta TYPESAFE_API_KEY");
  }

  async systemOne(state: unknown, questions: Record<string, JevQuestion>): Promise<JevResponse> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.cfg.timeoutMs);
    try {
      const res = await fetch(`${this.cfg.baseUrl.replace(/\/$/, "")}/v1/systemone`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.cfg.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: this.cfg.model, state, questions }),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`Jev HTTP ${res.status}: ${await res.text()}`);
      return (await res.json()) as JevResponse;
    } finally {
      clearTimeout(timer);
    }
  }

  async choose(state: unknown, instructions: string, criteria: Record<string, string>): Promise<ChoiceDecision> {
    const r = await this.systemOne(state, { q: { type: "choice", instructions, criteria } });
    const a = r.answers.q;
    if (!a || a.type !== "choice") throw new Error("Jev: respuesta sin choice");
    return { answer: a.choice, confidence: a.confidence, probabilities: a.probabilities };
  }

  async yesNo(state: unknown, instructions: string): Promise<number> {
    const r = await this.systemOne(state, { q: { type: "noul", instructions } });
    const a = r.answers.q;
    if (!a || a.type !== "noul") throw new Error("Jev: respuesta sin noul");
    return a.noul;
  }
}

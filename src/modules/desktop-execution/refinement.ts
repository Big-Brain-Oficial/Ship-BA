// Módulo C · Refinamiento progresivo de intenciones. Dueño: Integrante 3. Lógica pura (sin red).
// Principio: limitar las opciones VISIBLES, no lo que la persona puede expresar.
// Jev prioriza; esta regla decide si alcanza para elegir solo o si hay que preguntarle a la persona
// con 2 opciones más específicas. Los rechazos valen para esta sesión: no se guardan como preferencia.

export interface Candidate {
  id: string;
  label: string;
}

export interface RefineOptions {
  /** Ids descartados en esta sesión ("otras"). */
  rejected?: readonly string[];
  /** Confianza mínima para decidir sin preguntar. */
  minConfidence: number;
  /** Distancia mínima entre la primera y la segunda para no considerarlo ambiguo. Default 0,15. */
  margin?: number;
  /** Cuántas opciones mostrar cuando hay que preguntar. Default 2 (las que entran en pantalla). */
  visible?: number;
}

export type Refinement =
  | { kind: "decided"; id: string; label: string; confidence: number }
  | { kind: "ask"; reason: "low_confidence" | "ambiguous"; options: (Candidate & { score: number })[]; remaining: number }
  | { kind: "none_left" };

/**
 * Decide o pregunta. `scores` son las probabilidades de Jev por id (0 a 1); ids sin puntaje cuentan 0.
 * Se renormaliza sobre lo que queda después de sacar los rechazados.
 */
export function refine(candidates: readonly Candidate[], scores: Record<string, number>, opts: RefineOptions): Refinement {
  const rejected = new Set(opts.rejected ?? []);
  const left = candidates.filter((c) => !rejected.has(c.id));
  if (!left.length) return { kind: "none_left" };

  const raw = left.map((c) => ({ ...c, score: Math.max(0, scores[c.id] ?? 0) }));
  const total = raw.reduce((s, c) => s + c.score, 0);
  const ranked = raw
    .map((c) => ({ ...c, score: total > 0 ? c.score / total : 1 / raw.length }))
    .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));

  const [first, second] = ranked;
  const margin = opts.margin ?? 0.15;
  const gap = first!.score - (second?.score ?? 0);
  if (first!.score >= opts.minConfidence && gap >= margin) {
    return { kind: "decided", id: first!.id, label: first!.label, confidence: round(first!.score) };
  }
  const visible = opts.visible ?? 2;
  return {
    kind: "ask",
    reason: first!.score < opts.minConfidence ? "low_confidence" : "ambiguous",
    options: ranked.slice(0, visible).map((c) => ({ ...c, score: round(c.score) })),
    remaining: Math.max(0, ranked.length - visible),
  };
}

/** Puntajes por id a partir de una respuesta "choice": usa las probabilidades; si no vinieron, reparte el resto. */
export function scoresFromDecision(
  d: { answer: string; confidence: number; probabilities?: Record<string, number> },
  ids: readonly string[],
): Record<string, number> {
  const p = d.probabilities ?? {};
  if (ids.some((id) => typeof p[id] === "number")) return p;
  const rest = ids.length > 1 ? (1 - d.confidence) / (ids.length - 1) : 0;
  return Object.fromEntries(ids.map((id) => [id, id === d.answer ? d.confidence : rest]));
}

const round = (x: number): number => Math.round(x * 1000) / 1000;

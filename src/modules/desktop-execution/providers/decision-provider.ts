// Módulo C · SOLO SERVIDOR · Abstracción del proveedor de decisiones. Dueño: Integrante 3.
// Jev no genera texto: recibe un estado y preguntas tipadas y devuelve decisiones con probabilidad.
// El resto del sistema habla con esta interfaz, nunca con TypeSafe directamente.

export interface ChoiceDecision {
  answer: string;
  confidence: number;
  probabilities: Record<string, number>;
}

export interface DecisionProvider {
  readonly kind: "jev" | "mock";
  /** Pregunta tipo "choice": elegir una clave de `criteria` (clave → descripción). */
  choose(state: unknown, instructions: string, criteria: Record<string, string>): Promise<ChoiceDecision>;
  /** Pregunta tipo "noul": probabilidad (0 a 1) de que la afirmación sea verdadera. */
  yesNo(state: unknown, instructions: string): Promise<number>;
}

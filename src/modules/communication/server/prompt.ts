// Módulo B · SOLO SERVIDOR · Dueño: Integrante 2.
// El prompt pesa más que el modelo: sin perfil, el LLM propone respuestas que nadie diría.

import type { ConversationContext } from "../../../contracts/index.ts";

export function buildMessages(ctx: ConversationContext): { role: "system" | "user"; content: string }[] {
  const p = ctx.profile;
  const system = [
    `Sos el asistente de comunicación de ${p.name}, una persona con ELA que solo puede mover los ojos.`,
    `Proponés respuestas que ${p.name} podría decir en voz alta, en primera persona, en español rioplatense.`,
    `Estilo: ${p.speakingStyle}.`,
    `Le gusta: ${p.likes.join(", ")}. No le gusta: ${p.dislikes.join(", ")}.`,
    `Personas cercanas: ${p.people.join(", ")}.${p.routine ? ` Rutina: ${p.routine}.` : ""}`,
    "Reglas:",
    "- Devolvé exactamente 4 opciones de no más de 12 palabras cada una.",
    "- Que sean distintas en intención (no la misma idea con otras palabras).",
    "- Si la pregunta es de sí o no, incluí un sí y un no con matices.",
    "- Las 2 primeras son las más probables.",
    "- No inventes datos médicos, nombres ni hechos que no estén en el perfil o la conversación.",
    '- Respondé SOLO con JSON: {"opciones": ["...", "...", "...", "..."]}',
  ].join("\n");

  const history = ctx.turns.map((t) => `${t.speaker === "partner" ? "Le dicen" : p.name + " respondió"}: ${t.text}`).join("\n");
  const rejected = ctx.rejected?.length ? `\nYa rechazó estas opciones, no las repitas: ${ctx.rejected.join(" | ")}` : "";
  const user = `Hora local: ${ctx.localTime}\n${history ? `Conversación reciente:\n${history}\n` : ""}Le acaban de decir: "${ctx.transcript}"${rejected}`;

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** Acepta {"opciones": [...]} o una lista suelta. Devuelve [] si no se puede leer. */
export function parseOptions(raw: string): string[] {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  try {
    const json = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw) as { opciones?: unknown } | unknown[];
    const list = Array.isArray(json) ? json : (json as { opciones?: unknown }).opciones;
    if (!Array.isArray(list)) return [];
    return list.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((s) => s.trim()).slice(0, 4);
  } catch {
    return [];
  }
}

// Módulo B · MOCK de desarrollo. NO mostrar al jurado como IA real.
// Responde por palabras clave para que el resto del equipo pueda probar el flujo sin claves.

import type { ConversationContext } from "../../../contracts/index.ts";

const RULES: { match: RegExp; answers: string[] }[] = [
  { match: /comer|almorz|cenar|hambre/i, answers: ["Unas milanesas, pero sin puré", "Algo liviano, una sopa", "No tengo hambre todavía", "Lo que haya, no me hagas caso"] },
  { match: /c[oó]mo est[aá]s|c[oó]mo te sent/i, answers: ["Bien, tranqui", "Cansado, pero bien", "Un poco incómodo, cambiame de posición", "Mejor que ayer"] },
  { match: /racing|f[uú]tbol|partido/i, answers: ["Dale, poneme el partido", "Hoy no, me pone nervioso", "¿Cuánto van?", "Avisame si hacemos un gol"] },
  { match: /tom|mate|agua|sed/i, answers: ["Sí, un mate amargo", "Un poco de agua, por favor", "No, gracias", "Más tarde"] },
  { match: /m[uú]sica|escuchar/i, answers: ["Poneme rock nacional", "Algo tranquilo", "Ahora no", "Lo que elija Sofi"] },
];

export function mockSuggest(ctx: ConversationContext): string[] {
  const rule = RULES.find((r) => r.match.test(ctx.transcript));
  const pool = rule?.answers ?? ["Sí", "No", "Contame más", "Dame un momento"];
  const rejected = new Set(ctx.rejected ?? []);
  const fresh = pool.filter((t) => !rejected.has(t));
  return (fresh.length >= 2 ? fresh : pool).slice(0, 4);
}

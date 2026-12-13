// Módulo B · Frases fijas. No dependen del LLM ni de internet.
// Ayuda rápida = urgente: se dice con la voz local del navegador y suena un aviso.

import type { IntentOption } from "../../contracts/index.ts";

const speak = (id: string, label: string, source: IntentOption["source"], urgent = false, text = label): IntentOption => ({
  id,
  kind: "SPEAK",
  label,
  source,
  urgent,
  payload: { text },
});

/** Botones de ayuda rápida: siempre visibles abajo y a un gesto (↑ desde Escuchando). */
export const QUICK_HELP: IntentOption[] = [
  speak("qh-dolor", "Me duele algo", "quick_help", true, "Me duele algo, vení por favor."),
  speak("qh-aire", "Me falta el aire", "quick_help", true, "Me falta el aire. Vení ya."),
  speak("qh-aspirar", "Necesito que me aspiren", "quick_help", true, "Necesito que me aspiren."),
  speak("qh-bano", "Necesito ir al baño", "quick_help", true, "Necesito ir al baño."),
  speak("qh-posicion", "Cambiame de posición", "quick_help", true, "Cambiame de posición, por favor."),
  speak("qh-llamar", "Llamá a alguien", "quick_help", true, "Llamá a Laura, por favor."),
];

/** Respuestas cortas de todos los días (→ desde Escuchando). */
export const FREQUENT: IntentOption[] = [
  speak("fr-si", "Sí", "frequent"),
  speak("fr-no", "No", "frequent"),
  speak("fr-gracias", "Gracias", "frequent"),
  speak("fr-espera", "Esperá, dame un momento", "frequent"),
  speak("fr-repeti", "No entendí, repetí por favor", "frequent"),
  speak("fr-bien", "Estoy bien, tranqui", "frequent"),
];

/** Si el LLM falla o tarda más de config.suggestTimeoutMs. */
export const FALLBACK_ANSWERS: IntentOption[] = [
  speak("fb-si", "Sí", "fallback"),
  speak("fb-no", "No", "fallback"),
  speak("fb-repeti", "Repetí la pregunta", "fallback"),
  speak("fb-momento", "Dame un momento", "fallback"),
];

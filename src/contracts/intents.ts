// CONTRATO CONGELADO. Productores: Módulo B (SPEAK) y Módulo C (DESKTOP_ACTION).
// Consumidor y único que confirma: Módulo D (core).

import type { Gesture } from "./gestures.ts";
import type { ConversationContext } from "./conversation.ts";

export type IntentKind = "SPEAK" | "DESKTOP_ACTION";

export type IntentSource =
  | "llm" // respuesta generada a partir de la pregunta
  | "quick_help" // botones de ayuda rápida (urgentes)
  | "frequent" // frases fijas frecuentes
  | "choice_engine" // acciones rankeadas por uso repetido
  | "fallback"; // respuestas fijas si el LLM falla o tarda

export interface SpeakPayload {
  text: string;
}

export interface DesktopPayload {
  /** id del catálogo permitido (src/modules/desktop-execution/catalog.ts). */
  actionId: string;
  /** Objetivo en lenguaje natural, para Jev y para los logs. */
  goal: string;
}

interface IntentOptionBase {
  id: string;
  /** Texto que ve la persona en la tarjeta. Máximo ~12 palabras. */
  label: string;
  source: IntentSource;
  /** 0 a 1, opcional. Sirve para ordenar y para métricas. */
  score?: number;
  /** Ayuda urgente: se dice con la voz local, sin red. */
  urgent?: boolean;
}

export type IntentOption =
  | (IntentOptionBase & { kind: "SPEAK"; payload: SpeakPayload })
  | (IntentOptionBase & { kind: "DESKTOP_ACTION"; payload: DesktopPayload });

/** Solo el core crea esto, y solo después de una confirmación explícita. */
export interface ConfirmedIntent {
  option: IntentOption;
  confirmedAt: number;
  /** BLINK_LONG en uso real; CLICK/KEYBOARD para cuidador y demo. */
  confirmedBy: Extract<Gesture, "BLINK_LONG"> | "CLICK" | "KEYBOARD";
}

/** Módulo B: contexto → opciones para decir. */
export interface IntentGenerator {
  generate(ctx: ConversationContext): Promise<IntentOption[]>;
}

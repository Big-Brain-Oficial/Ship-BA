// CONTRATO CONGELADO. Dueño: Módulo D (core). Los demás solo lo leen.

export type AppPhase =
  | "Listening"
  | "Generating"
  | "Selecting"
  | "Confirming"
  | "Speaking"
  | "Executing"
  | "Completed"
  | "Cancelled"
  | "Error";

export const APP_PHASES: readonly AppPhase[] = [
  "Listening",
  "Generating",
  "Selecting",
  "Confirming",
  "Speaking",
  "Executing",
  "Completed",
  "Cancelled",
  "Error",
];

/** Qué conjunto de opciones se está mostrando. */
export type MenuKind = "answers" | "quick_help" | "frequent" | "actions";

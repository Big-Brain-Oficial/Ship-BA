// Módulo D · Anillo de progreso del gesto (lógica pura, se testea en Node).
import type { AppPhase, Gesture } from "../contracts/index.ts";

export interface GestureProgressValue {
  gesture: Gesture | null;
  /** 0 a 1. */
  value: number;
}

export const NO_PROGRESS: GestureProgressValue = { gesture: null, value: 0 };

/** Dónde se dibuja el anillo: sobre una tarjeta, sobre "↑", o en ningún lado. */
export type RingTarget = "left" | "right" | "up" | null;

export function ringTarget(p: GestureProgressValue, phase: AppPhase, highlighted: "left" | "right" | null): RingTarget {
  if (!p.gesture || p.value <= 0) return null;
  const choosing = phase === "Selecting" || phase === "Confirming";
  const home = phase === "Listening";
  if (p.gesture === "UP") return choosing || home ? "up" : null;
  if (p.gesture === "LEFT") return choosing || home ? "left" : null;
  if (p.gesture === "RIGHT") return choosing || home ? "right" : null;
  // Parpadeo largo: se llena sobre la tarjeta resaltada (solo tiene efecto al confirmar).
  return phase === "Confirming" ? highlighted : null;
}

/** Evita re-render en cada cuadro: solo cambia si el gesto cambia o el valor se mueve ≥ 2 %. */
export function sameProgress(a: GestureProgressValue, b: GestureProgressValue): boolean {
  return a.gesture === b.gesture && Math.abs(a.value - b.value) < 0.02;
}

/** Para probar el layout sin cámara: ?progress=LEFT:0.6 (gesto:valor). */
export function parseProgressOverride(search: string): GestureProgressValue | null {
  const raw = new URLSearchParams(search).get("progress");
  if (!raw) return null;
  const [g, v] = raw.split(":");
  const gesture = (["LEFT", "RIGHT", "UP", "BLINK_LONG"] as const).find((x) => x === g?.toUpperCase());
  const value = Number(v ?? "0.6");
  if (!gesture || !Number.isFinite(value)) return null;
  return { gesture, value: Math.max(0, Math.min(1, value)) };
}

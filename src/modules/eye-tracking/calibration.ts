// Módulo A · Dueño: Integrante 1.
// Calibración por persona: reposo + extremos → umbrales.
// TODO(Integrante 1): pantalla de calibración de 20 s (centro 3 s, izq 2 s, der 2 s, arriba 2 s, 2 parpadeos largos).

import type { EyeFeatures, Thresholds } from "./gesture-detector.ts";

export interface CalibrationSamples {
  neutral: EyeFeatures[];
  left: EyeFeatures[];
  right: EyeFeatures[];
  up: EyeFeatures[];
  blink: EyeFeatures[];
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Umbral = reposo + `fraction` de la distancia al extremo. */
export function computeThresholds(s: CalibrationSamples, fraction = 0.55): Thresholds {
  const nH = mean(s.neutral.map((f) => f.horizontal));
  const nUp = mean(s.neutral.map((f) => f.up));
  const nBlink = mean(s.neutral.map((f) => f.blink));
  const lH = mean(s.left.map((f) => f.horizontal));
  const rH = mean(s.right.map((f) => f.horizontal));
  const uUp = mean(s.up.map((f) => f.up));
  const bBlink = mean(s.blink.map((f) => f.blink));
  return {
    left: nH + (lH - nH) * fraction,
    right: nH + (rH - nH) * fraction,
    up: nUp + (uUp - nUp) * fraction,
    blink: nBlink + (bBlink - nBlink) * fraction,
  };
}

const KEY = "hco.thresholds.v1";

export function saveThresholds(t: Thresholds): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(t));
  } catch {
    /* sin almacenamiento: se usan los valores por defecto */
  }
}

export function loadThresholds(): Thresholds | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Thresholds) : null;
  } catch {
    return null;
  }
}

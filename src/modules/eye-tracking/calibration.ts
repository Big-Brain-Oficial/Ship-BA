// Módulo A · Dueño: Integrante 1.
// Calibración por persona: reposo + extremos → umbrales.
// La lógica de pasos y muestreo es pura (se testea en Node); la pantalla está en CalibrationScreen.tsx.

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

// ---------- Guion de la calibración ----------

/** A qué balde van las muestras del paso (null = no se muestrea). */
export type SampleBucket = keyof CalibrationSamples;

export interface CalibrationStep {
  id: string;
  /** Instrucción grande en pantalla. */
  text: string;
  durationMs: number;
  bucket: SampleBucket | null;
  /** Dónde se dibuja el punto a mirar. */
  target: "center" | "left" | "right" | "up" | "none";
  /** Pitido al empezar el paso (sirve con los ojos cerrados). */
  beep?: "close" | "open";
}

/** Centro 3 s, izquierda 2 s, derecha 2 s, arriba 2 s y 2 parpadeos largos guiados. */
export const CALIBRATION_STEPS: readonly CalibrationStep[] = [
  { id: "prep", text: "Preparate: mirá el punto", durationMs: 3000, bucket: null, target: "center" },
  { id: "center", text: "Mirá al centro", durationMs: 3000, bucket: "neutral", target: "center" },
  { id: "left", text: "Mirá a la izquierda", durationMs: 2000, bucket: "left", target: "left" },
  { id: "right", text: "Mirá a la derecha", durationMs: 2000, bucket: "right", target: "right" },
  { id: "up", text: "Mirá arriba", durationMs: 2000, bucket: "up", target: "up" },
  { id: "close1", text: "Cerrá los ojos hasta el pitido", durationMs: 1500, bucket: "blink", target: "none", beep: "close" },
  { id: "open1", text: "Abrí los ojos", durationMs: 1000, bucket: null, target: "center", beep: "open" },
  { id: "close2", text: "Cerrá los ojos otra vez", durationMs: 1500, bucket: "blink", target: "none", beep: "close" },
  { id: "open2", text: "Abrí los ojos", durationMs: 1000, bucket: null, target: "center", beep: "open" },
];

export const CALIBRATION_TOTAL_MS = CALIBRATION_STEPS.reduce((a, s) => a + s.durationMs, 0);

/** Al empezar cada paso los ojos todavía están viajando: se descarta este tramo. */
export const SETTLE_MS = 500;

export interface StepState {
  index: number;
  step: CalibrationStep;
  /** 0..1 dentro del paso. */
  stepProgress: number;
  /** 0..1 de toda la calibración. */
  totalProgress: number;
  /** ms desde que empezó el paso. */
  inStepMs: number;
  done: boolean;
}

/** En qué paso estamos a `elapsedMs` del inicio. */
export function stepAt(elapsedMs: number, steps: readonly CalibrationStep[] = CALIBRATION_STEPS): StepState {
  const total = steps.reduce((a, s) => a + s.durationMs, 0);
  const t = Math.max(0, elapsedMs);
  let start = 0;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!;
    if (t < start + step.durationMs) {
      const inStepMs = t - start;
      return { index: i, step, stepProgress: inStepMs / step.durationMs, totalProgress: t / total, inStepMs, done: false };
    }
    start += step.durationMs;
  }
  const last = steps.length - 1;
  return { index: last, step: steps[last]!, stepProgress: 1, totalProgress: 1, inStepMs: steps[last]!.durationMs, done: true };
}

export const emptySamples = (): CalibrationSamples => ({ neutral: [], left: [], right: [], up: [], blink: [] });

export interface Sampler {
  /** Agrega un cuadro. Devuelve el balde donde cayó, o null si se descartó. */
  add(f: EyeFeatures, elapsedMs: number): SampleBucket | null;
  samples(): CalibrationSamples;
}

/** Acumula cuadros en el balde del paso actual, sin transiciones ni cuadros sin cara. */
export function createSampler(steps: readonly CalibrationStep[] = CALIBRATION_STEPS, settleMs = SETTLE_MS): Sampler {
  const s = emptySamples();
  return {
    add(f, elapsedMs) {
      const st = stepAt(elapsedMs, steps);
      if (st.done || !st.step.bucket || !f.facePresent || st.inStepMs < settleMs) return null;
      s[st.step.bucket].push({ ...f });
      return st.step.bucket;
    },
    samples: () => s,
  };
}

// ---------- Validación ----------

/** Mínimo de cuadros por balde (a 25 fps, 1,5 s útiles ≈ 37; dejamos margen). */
export const MIN_SAMPLES = 10;

export interface CalibrationCheck {
  ok: boolean;
  /** Problemas que impiden guardar. */
  errors: string[];
  /** Cosas raras que conviene mirar pero no frenan. */
  warnings: string[];
  /** true si izquierda da positivo y derecha negativo: el signo de `horizontal` está al revés. */
  horizontalInverted: boolean;
}

const LABEL: Record<SampleBucket, string> = {
  neutral: "centro",
  left: "izquierda",
  right: "derecha",
  up: "arriba",
  blink: "ojos cerrados",
};

export function validateSamples(s: CalibrationSamples, minSamples = MIN_SAMPLES): CalibrationCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const k of Object.keys(LABEL) as SampleBucket[]) {
    if (s[k].length < minSamples) errors.push(`Pocas muestras en "${LABEL[k]}" (${s[k].length}). ¿Se te veía la cara?`);
  }
  const nH = mean(s.neutral.map((f) => f.horizontal));
  const lH = mean(s.left.map((f) => f.horizontal));
  const rH = mean(s.right.map((f) => f.horizontal));
  const nUp = mean(s.neutral.map((f) => f.up));
  const uUp = mean(s.up.map((f) => f.up));
  const nB = mean(s.neutral.map((f) => f.blink));
  const bB = mean(s.blink.map((f) => f.blink));

  const horizontalInverted = errors.length === 0 && lH > nH && rH < nH;
  if (horizontalInverted) {
    errors.push("El signo de horizontal está invertido (izquierda dio positivo). Hay que corregirlo en mediapipe-source.ts.");
  } else if (errors.length === 0 && !(lH < nH && nH < rH)) {
    errors.push("Izquierda y derecha no se distinguen. Repetí moviendo bien los ojos.");
  }
  if (errors.length === 0 && uUp <= nUp) errors.push("Mirar arriba no se distingue del centro. Repetí.");
  if (errors.length === 0 && bB <= nB) errors.push("Ojos cerrados no se distingue de abiertos. Repetí.");

  if (errors.length === 0) {
    if (rH - lH < 0.2) warnings.push("Poco recorrido horizontal: puede haber gestos falsos.");
    if (uUp - nUp < 0.15) warnings.push("Poco recorrido hacia arriba.");
    if (bB - nB < 0.3) warnings.push("El parpadeo se distingue poco.");
  }
  return { ok: errors.length === 0, errors, warnings, horizontalInverted };
}

// ---------- Dibujo ----------

/** Posición 0..100 de `value` en una barra de `min` a `max`, recortada a los bordes. */
export function barPercent(value: number, min: number, max: number): number {
  if (!(max > min) || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
}

// ---------- Persistencia ----------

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

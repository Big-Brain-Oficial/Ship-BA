// Módulo A · Dueño: Integrante 1.
// Calibración por persona: reposo + extremos → umbrales.
// La lógica de pasos y muestreo es pura (se testea en Node); la pantalla está en CalibrationScreen.tsx.

import { DEFAULT_THRESHOLDS, type EyeFeatures, type Thresholds } from "./gesture-detector.ts";

export interface CalibrationSamples {
  neutral: EyeFeatures[];
  left: EyeFeatures[];
  right: EyeFeatures[];
  up: EyeFeatures[];
  blink: EyeFeatures[];
}

/** Señales con el extra opcional de cejas (browInnerUp), si la fuente lo manda. */
export type CalibFeatures = EyeFeatures & { brow?: number };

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

/** A qué balde van las muestras del paso. */
export type SampleBucket = keyof CalibrationSamples;
/** Gestos con umbral propio. */
export type GestureKey = keyof Thresholds;

export interface CalibrationStep {
  id: string;
  /** Instrucción gigante, con verbo. */
  text: string;
  /** Aclaración chica debajo (se lee durante la cuenta regresiva). */
  hint?: string;
  durationMs: number;
  bucket: SampleBucket;
  /** Dónde se dibuja el cuadrado a mirar. */
  target: "center" | "left" | "right" | "up";
  /** Muestrear las cejas (browInnerUp) como "up". */
  useBrow?: boolean;
}

/** Cuenta regresiva 3-2-1 antes de cada paso. */
export const COUNTDOWN_MS = 3000;
/** El cuadrado queda en verde este tiempo al terminar cada paso. */
export const DONE_MS = 600;
/** Al empezar cada paso los ojos todavía están viajando: se descarta este tramo. */
export const SETTLE_MS = 500;

const STEP_CENTER: CalibrationStep = { id: "center", text: "MIRÁ EL CUADRADO", hint: "Quedate quieto mirando al centro", durationMs: 3000, bucket: "neutral", target: "center" };
const STEP_LEFT: CalibrationStep = { id: "left", text: "MIRÁ A LA IZQUIERDA", hint: "Solo los ojos, sin mover la cabeza", durationMs: 2000, bucket: "left", target: "left" };
const STEP_RIGHT: CalibrationStep = { id: "right", text: "MIRÁ A LA DERECHA", hint: "Solo los ojos, sin mover la cabeza", durationMs: 2000, bucket: "right", target: "right" };
const STEP_UP: CalibrationStep = { id: "up", text: "MIRÁ ARRIBA", hint: "Solo los ojos, sin mover la cabeza", durationMs: 2000, bucket: "up", target: "up" };
const STEP_BROW: CalibrationStep = { id: "brow", text: "SUBÍ LAS CEJAS", hint: "Mantenelas arriba hasta que el cuadrado se ponga verde", durationMs: 2000, bucket: "up", target: "center", useBrow: true };
const BLINK_HINT = "Cuando llegue a 0, cerralos, contá hasta 2 y abrilos";
const STEP_BLINK1: CalibrationStep = { id: "blink1", text: "CERRÁ LOS OJOS AHORA", hint: BLINK_HINT, durationMs: 2000, bucket: "blink", target: "center" };
const STEP_BLINK2: CalibrationStep = { id: "blink2", text: "CERRÁ LOS OJOS OTRA VEZ", hint: BLINK_HINT, durationMs: 2000, bucket: "blink", target: "center" };

/** "gaze": arriba = mirar arriba. "brow": arriba = subir las cejas (respaldo). */
export type UpSource = "gaze" | "brow";

/** Guion completo. Con `brow`, el centro también muestrea las cejas para tener su reposo. */
export function buildSteps(upSource: UpSource = "gaze"): CalibrationStep[] {
  const center = upSource === "brow" ? { ...STEP_CENTER, useBrow: true } : STEP_CENTER;
  const up = upSource === "brow" ? STEP_BROW : STEP_UP;
  return [center, STEP_LEFT, STEP_RIGHT, up, STEP_BLINK1, STEP_BLINK2];
}

export const CALIBRATION_STEPS: readonly CalibrationStep[] = buildSteps("gaze");

/** Pasos para repetir un solo gesto (se conservan las otras muestras). */
export function stepsForRetry(g: GestureKey, upSource: UpSource = "gaze"): CalibrationStep[] {
  const all = buildSteps(upSource);
  if (g === "up" && upSource === "brow") return all.filter((s) => s.bucket === "neutral" || s.bucket === "up");
  return all.filter((s) => s.bucket === g);
}

/** Probar cejas como "arriba": reposo y cejas arriba, las dos con browInnerUp. */
export const BROW_TRIAL_STEPS: readonly CalibrationStep[] = stepsForRetry("up", "brow");

export const stepTotalMs = (s: CalibrationStep): number => COUNTDOWN_MS + s.durationMs + DONE_MS;
export const totalMs = (steps: readonly CalibrationStep[]): number => steps.reduce((a, s) => a + stepTotalMs(s), 0);
export const CALIBRATION_TOTAL_MS = totalMs(CALIBRATION_STEPS);

export type StepPhase = "countdown" | "active" | "done";

export interface StepState {
  index: number;
  step: CalibrationStep;
  phase: StepPhase;
  /** 3, 2, 1 durante la cuenta regresiva; 0 en el resto. */
  countdown: number;
  /** ms desde que empezó la fase actual. */
  inPhaseMs: number;
  /** 0..1 de la fase actual. */
  phaseProgress: number;
  /** 0..1 de toda la calibración. */
  totalProgress: number;
  finished: boolean;
}

/** En qué paso y fase estamos a `elapsedMs` del inicio. */
export function stepAt(elapsedMs: number, steps: readonly CalibrationStep[] = CALIBRATION_STEPS): StepState {
  const total = totalMs(steps);
  const t = Math.max(0, elapsedMs);
  let start = 0;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!;
    const local = t - start;
    if (local < stepTotalMs(step)) {
      const base = { index: i, step, totalProgress: t / total, finished: false };
      if (local < COUNTDOWN_MS) {
        const countdown = Math.ceil((COUNTDOWN_MS - local) / 1000);
        return { ...base, phase: "countdown", countdown, inPhaseMs: local, phaseProgress: local / COUNTDOWN_MS };
      }
      const inActive = local - COUNTDOWN_MS;
      if (inActive < step.durationMs) {
        return { ...base, phase: "active", countdown: 0, inPhaseMs: inActive, phaseProgress: inActive / step.durationMs };
      }
      const inDone = inActive - step.durationMs;
      return { ...base, phase: "done", countdown: 0, inPhaseMs: inDone, phaseProgress: inDone / DONE_MS };
    }
    start += stepTotalMs(step);
  }
  const last = steps.length - 1;
  return { index: last, step: steps[last]!, phase: "done", countdown: 0, inPhaseMs: DONE_MS, phaseProgress: 1, totalProgress: 1, finished: true };
}

export const emptySamples = (): CalibrationSamples => ({ neutral: [], left: [], right: [], up: [], blink: [] });

export interface Sampler {
  /** Agrega un cuadro. Devuelve el balde donde cayó, o null si se descartó. */
  add(f: CalibFeatures, elapsedMs: number): SampleBucket | null;
  samples(): CalibrationSamples;
}

/** Acumula cuadros solo en la fase activa, sin el arranque ni cuadros sin cara. */
export function createSampler(steps: readonly CalibrationStep[] = CALIBRATION_STEPS, settleMs = SETTLE_MS): Sampler {
  const s = emptySamples();
  return {
    add(f, elapsedMs) {
      const st = stepAt(elapsedMs, steps);
      if (st.finished || st.phase !== "active" || !f.facePresent || st.inPhaseMs < settleMs) return null;
      const { brow, ...eye } = f;
      if (st.step.useBrow) {
        if (typeof brow !== "number") return null; // la fuente no manda cejas
        s[st.step.bucket].push({ ...eye, up: brow });
      } else {
        s[st.step.bucket].push(eye);
      }
      return st.step.bucket;
    },
    samples: () => s,
  };
}

/** Reemplaza en `base` los baldes que la nueva tanda trajo con muestras. */
export function mergeSamples(base: CalibrationSamples, next: CalibrationSamples): CalibrationSamples {
  const out = { ...base };
  for (const k of Object.keys(next) as SampleBucket[]) if (next[k].length > 0) out[k] = next[k];
  return out;
}

/**
 * Con los ojos cerrados no se ve cuándo abrirlos: la tanda de parpadeo mezcla cuadros cerrados y abiertos.
 * Se quedan solo los que pasan la mitad entre el reposo y el máximo.
 */
export function trimBlink(s: CalibrationSamples): CalibrationSamples {
  if (s.blink.length === 0) return s;
  const rest = mean(s.neutral.map((f) => f.blink));
  const max = Math.max(...s.blink.map((f) => f.blink));
  const cut = rest + (max - rest) / 2;
  return { ...s, blink: s.blink.filter((f) => f.blink >= cut) };
}

// ---------- Resultado ----------

/** Mínimo de cuadros por balde (a 25 fps, 1,5 s útiles ≈ 37; dejamos margen). */
export const MIN_SAMPLES = 10;
/** Un umbral más cerca de 0 que esto dispara gestos solos: se usa el de fábrica. */
export const MIN_ABS_THRESHOLD = 0.15;

/** Pone el valor de fábrica en los umbrales demasiado cerca de 0 (o inválidos). */
export function applySafetyMinimums(
  t: Thresholds,
  min = MIN_ABS_THRESHOLD,
  defaults: Thresholds = DEFAULT_THRESHOLDS,
): { thresholds: Thresholds; replaced: GestureKey[] } {
  const ok = (k: GestureKey, v: number): boolean => Number.isFinite(v) && (k === "left" ? v <= -min : v >= min);
  const thresholds = { ...t };
  const replaced: GestureKey[] = [];
  for (const k of ["left", "right", "up", "blink"] as GestureKey[]) {
    if (!ok(k, t[k])) {
      thresholds[k] = defaults[k];
      replaced.push(k);
    }
  }
  return { thresholds, replaced };
}

export interface CalibrationResult {
  /** Listos para guardar (con los mínimos aplicados). */
  thresholds: Thresholds;
  /** Calculados, antes de los mínimos. */
  raw: Thresholds;
  /** Gestos que quedaron con el valor de fábrica: hay que repetir ese paso. */
  retry: GestureKey[];
  /** Impiden guardar. */
  errors: string[];
  horizontalInverted: boolean;
  /** Arriba no anduvo con la mirada: ofrecer las cejas. */
  offerBrow: boolean;
  ok: boolean;
}

/** Muestras → umbrales seguros + qué repetir. */
export function finishCalibration(samples: CalibrationSamples, upSource: UpSource = "gaze", minSamples = MIN_SAMPLES): CalibrationResult {
  const s = trimBlink(samples);
  const errors: string[] = [];
  if (s.neutral.length < minSamples) errors.push("No te vi mirando al centro. ¿Se te veía la cara?");

  const nH = mean(s.neutral.map((f) => f.horizontal));
  const lH = mean(s.left.map((f) => f.horizontal));
  const rH = mean(s.right.map((f) => f.horizontal));
  const horizontalInverted = s.left.length >= minSamples && s.right.length >= minSamples && lH > nH && rH < nH;
  if (horizontalInverted) errors.push("El signo de horizontal está invertido (izquierda dio positivo). Hay que corregirlo en mediapipe-source.ts.");

  const raw = computeThresholds(s);
  const { thresholds, replaced } = applySafetyMinimums(raw);
  const few = (["left", "right", "up", "blink"] as GestureKey[]).filter((k) => s[k].length < minSamples);
  for (const k of few) if (!replaced.includes(k)) {
    thresholds[k] = DEFAULT_THRESHOLDS[k];
    replaced.push(k);
  }
  const retry = (["left", "right", "up", "blink"] as GestureKey[]).filter((k) => replaced.includes(k));
  return {
    thresholds,
    raw,
    retry,
    errors,
    horizontalInverted,
    offerBrow: upSource === "gaze" && retry.includes("up"),
    ok: errors.length === 0,
  };
}

export const GESTURE_LABEL: Record<GestureKey, string> = {
  left: "izquierda",
  right: "derecha",
  up: "arriba",
  blink: "parpadeo largo",
};

// ---------- Dibujo ----------

/** Posición 0..100 de `value` en una barra de `min` a `max`, recortada a los bordes. */
export function barPercent(value: number, min: number, max: number): number {
  if (!(max > min) || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
}

// ---------- Persistencia ----------

const KEY = "hco.thresholds.v1";
const UP_KEY = "hco.upSource.v1";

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

/** Qué gesto cuenta como "arriba". La fuente lo lee para decidir qué manda en `up`. */
export function saveUpSource(u: UpSource): void {
  try {
    localStorage.setItem(UP_KEY, u);
  } catch {
    /* nada */
  }
}

export function loadUpSource(): UpSource {
  try {
    return localStorage.getItem(UP_KEY) === "brow" ? "brow" : "gaze";
  } catch {
    return "gaze";
  }
}

// Módulo A · Dueño: Integrante 1.
// Lógica pura (sin cámara): señales por cuadro → GestureEvent filtrado.
// Se testea en tests/gesture-detector.test.ts sin navegador.

import type { Gesture, GestureEvent, GestureSourceKind } from "../../contracts/index.ts";

/** Señales normalizadas por cuadro. Las produce mediapipe-source.ts. */
export interface EyeFeatures {
  /** Negativo = mirada a la izquierda de la persona, positivo = derecha (tras calibrar el signo). */
  horizontal: number;
  /** 0 a 1. */
  up: number;
  /** 0 a 1 (1 = ojos cerrados). */
  blink: number;
  facePresent: boolean;
}

export interface Thresholds {
  left: number; // valor negativo
  right: number;
  up: number;
  blink: number;
}

export interface DetectorOptions {
  thresholds: Thresholds;
  /** Tiempo que hay que sostener una mirada. */
  dwellMs: number;
  /** Ojos cerrados más que esto = parpadeo largo (los naturales duran mucho menos). */
  blinkMs: number;
  /** Pausa mínima entre gestos. */
  refractoryMs: number;
  source: GestureSourceKind;
}

export const DEFAULT_THRESHOLDS: Thresholds = { left: -0.35, right: 0.35, up: 0.4, blink: 0.5 };

export const DEFAULT_DETECTOR_OPTIONS: DetectorOptions = {
  thresholds: DEFAULT_THRESHOLDS,
  dwellMs: 600,
  blinkMs: 700,
  refractoryMs: 900,
  source: "mediapipe",
};

// 150 ms tolera caídas a ~7 fps (un par de cuadros perdidos a 18 fps) sin cortar el gesto; más que eso lo reinicia.
export const MAX_FRAME_GAP_MS = 150;

export class GestureDetector {
  private candidate: Gesture | null = null;
  private candidateSince = 0;
  private lastFrameAt = -Infinity;
  private lastFiredAt = -Infinity;
  /** Después de un gesto hay que volver al centro antes del siguiente. */
  private mustReturnToCenter = false;
  private readonly opts: DetectorOptions;

  constructor(opts: Partial<DetectorOptions> = {}) {
    this.opts = { ...DEFAULT_DETECTOR_OPTIONS, ...opts, thresholds: { ...DEFAULT_THRESHOLDS, ...opts.thresholds } };
  }

  setThresholds(t: Thresholds): void {
    this.opts.thresholds = t;
    this.candidate = null;
  }

  /** Clasifica un cuadro sin tiempo: qué gesto "se está haciendo" ahora. */
  classify(f: EyeFeatures): Gesture | null {
    const t = this.opts.thresholds;
    if (!f.facePresent) return null;
    if (f.blink >= t.blink) return "BLINK_LONG"; // con ojos cerrados se ignora la mirada
    if (f.up >= t.up) return "UP";
    if (f.horizontal <= t.left) return "LEFT";
    if (f.horizontal >= t.right) return "RIGHT";
    return null;
  }

  /** Llamar una vez por cuadro con tiempo monotónico en ms. */
  update(f: EyeFeatures, now: number): GestureEvent | null {
    if (now - this.lastFrameAt > MAX_FRAME_GAP_MS) this.candidate = null;
    this.lastFrameAt = now;
    if (!f.facePresent) {
      this.candidate = null;
      return null;
    }
    const current = this.classify(f);

    if (current === null) {
      this.candidate = null;
      this.mustReturnToCenter = false;
      return null;
    }
    if (this.mustReturnToCenter) return null;
    if (now - this.lastFiredAt < this.opts.refractoryMs) return null;

    if (current !== this.candidate) {
      this.candidate = current;
      this.candidateSince = now;
      return null;
    }

    const needed = current === "BLINK_LONG" ? this.opts.blinkMs : this.opts.dwellMs;
    const held = now - this.candidateSince;
    if (held < needed) return null;

    this.lastFiredAt = now;
    this.mustReturnToCenter = true;
    this.candidate = null;
    return {
      type: "GESTURE",
      gesture: current,
      timestamp: Date.now(),
      confidence: Math.min(1, held / (needed * 1.5)),
      source: this.opts.source,
    };
  }

  /** Progreso 0..1 del gesto en curso, para dibujar el anillo que se llena. */
  progress(now: number): { gesture: Gesture | null; value: number } {
    if (!this.candidate || this.mustReturnToCenter) return { gesture: null, value: 0 };
    const needed = this.candidate === "BLINK_LONG" ? this.opts.blinkMs : this.opts.dwellMs;
    return { gesture: this.candidate, value: Math.min(1, (now - this.candidateSince) / needed) };
  }
}

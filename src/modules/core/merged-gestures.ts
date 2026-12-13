// Módulo D · Fuente principal (MediaPipe) + respaldo oculto (teclado) a la vez.
// Plan B de la demo: si la mirada falla, alguien fuera de cámara sigue con flechas y Espacio.
// Si la cámara no arranca, no se cae la app: queda el respaldo.
//
// Anillo de progreso (A5), en orden de preferencia:
//   1. la fuente expone progress(now)            → se usa tal cual
//   2. la fuente expone onProgress(gesture, value) → se guarda el último valor (MediaPipe hoy)
//   3. la fuente expone onFeatures(listener)     → detector "espejo": recibe las mismas señales
//      suavizadas que el detector real, con los mismos umbrales, y solo calcula el progreso
//      (nunca emite gestos). Así el anillo anda hoy sin tocar eye-tracking.

import type { EyeTrackingEvent, Gesture, GestureSource } from "../../contracts/index.ts";
import type { MediaPipeGestureSource } from "../eye-tracking/mediapipe-source.ts";
import { GestureDetector, type Thresholds } from "../eye-tracking/index.ts";
import { loadThresholds } from "../eye-tracking/calibration.ts";

type Progress = { gesture: Gesture | null; value: number };
/** Señales por cuadro y umbrales: los define eye-tracking; acá solo se reenvían. */
type FeaturesListener = Parameters<MediaPipeGestureSource["onFeatures"]>[0];
type Primary = GestureSource & {
  progress?: (now: number) => Progress;
  onProgress?: MediaPipeGestureSource["onProgress"];
  onFeatures?: (listener: FeaturesListener) => () => void;
  setThresholds?: (t: Thresholds) => void;
};

export interface MergedOptions {
  /** Umbrales del detector espejo. Por defecto, los guardados por la calibración (como hace MediaPipe). */
  thresholds?: Thresholds | null;
  /** Reloj del detector espejo; el mismo que usa mediapipe-source (performance.now). */
  clock?: () => number;
}

const IDLE: Progress = { gesture: null, value: 0 };

export class MergedGestureSource implements GestureSource {
  readonly kind: GestureSource["kind"];
  /** Último error al arrancar la fuente principal (null si anduvo). */
  primaryError: Error | null = null;
  // Opcionales que solo existen si la principal los tiene. Con `declare` no se crea el campo:
  // así `"onFeatures" in gestures` (App.tsx, tecla C) sigue siendo false sin cámara.
  /** A5: anillo de progreso. */
  declare readonly progress?: (now: number) => Progress;
  /** Calibración: señales por cuadro. */
  declare readonly onFeatures?: (listener: FeaturesListener) => () => void;
  /** Calibración: umbrales nuevos sin recargar. */
  declare readonly setThresholds?: (t: Thresholds) => void;

  private mirror: GestureDetector | null = null;
  private lastProgress: Progress = IDLE;
  private progressUnsub: (() => void) | null = null;
  private readonly clock: () => number;

  constructor(
    readonly primary: Primary,
    readonly backup: GestureSource,
    opts: MergedOptions = {},
  ) {
    this.kind = primary.kind;
    this.clock = opts.clock ?? (() => performance.now());
    const p = primary;

    if (typeof p.progress === "function") {
      this.progress = (now) => p.progress!(now);
    } else if (typeof p.onProgress === "function") {
      this.progress = () => this.lastProgress;
    } else if (typeof p.onFeatures === "function") {
      const thresholds = opts.thresholds !== undefined ? opts.thresholds : loadThresholds();
      this.mirror = new GestureDetector({ thresholds: thresholds ?? undefined, source: p.kind });
      this.progress = (now) => this.mirror!.progress(now);
    }

    if (typeof p.onFeatures === "function") this.onFeatures = (l) => p.onFeatures!(l);
    if (typeof p.setThresholds === "function") {
      this.setThresholds = (t) => {
        p.setThresholds!(t);
        this.mirror?.setThresholds(t); // el espejo sigue al detector real
      };
    }
  }

  /** Para CameraPreview (la busca por nombre). */
  get video(): HTMLVideoElement | undefined {
    return (this.primary as unknown as { video?: HTMLVideoElement }).video;
  }

  async start(): Promise<void> {
    await this.backup.start();
    this.listenProgress();
    try {
      await this.primary.start();
      this.primaryError = null;
    } catch (err) {
      this.primaryError = err as Error;
      console.warn("[core] la fuente principal de gestos no arrancó; sigue el respaldo", err);
    }
  }

  stop(): void {
    this.progressUnsub?.();
    this.progressUnsub = null;
    this.lastProgress = IDLE;
    this.primary.stop();
    this.backup.stop();
  }

  subscribe(listener: (e: EyeTrackingEvent) => void): () => void {
    const a = this.primary.subscribe(listener);
    const b = this.backup.subscribe(listener);
    return () => {
      a();
      b();
    };
  }

  private listenProgress(): void {
    if (this.progressUnsub) return;
    const p = this.primary;
    if (typeof p.progress === "function") return;
    if (typeof p.onProgress === "function") {
      this.progressUnsub = p.onProgress((gesture, value) => (this.lastProgress = { gesture, value }));
    } else if (this.mirror && typeof p.onFeatures === "function") {
      const mirror = this.mirror;
      // Los eventos del espejo se descartan: los gestos reales los emite la fuente.
      this.progressUnsub = p.onFeatures((f) => void mirror.update(f, this.clock()));
    }
  }
}

// Módulo D · Fuente principal (MediaPipe) + respaldo oculto (teclado) a la vez.
// Plan B de la demo: si la mirada falla, alguien fuera de cámara sigue con flechas y Espacio.
// Si la cámara no arranca, no se cae la app: queda el respaldo.

import type { EyeTrackingEvent, GestureSource } from "../../contracts/index.ts";
import type { MediaPipeGestureSource } from "../eye-tracking/mediapipe-source.ts";
import type { Thresholds } from "../eye-tracking/index.ts";

type Progress = { gesture: import("../../contracts/index.ts").Gesture | null; value: number };
/** Señales por cuadro y umbrales: los define eye-tracking; acá solo se reenvían. */
type FeaturesListener = Parameters<MediaPipeGestureSource["onFeatures"]>[0];
type Primary = GestureSource & {
  progress?: (now: number) => Progress;
  onFeatures?: (listener: FeaturesListener) => () => void;
  setThresholds?: (t: Thresholds) => void;
};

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

  constructor(
    readonly primary: Primary,
    readonly backup: GestureSource,
  ) {
    this.kind = primary.kind;
    const p = primary;
    if (typeof p.progress === "function") this.progress = (now) => p.progress!(now);
    if (typeof p.onFeatures === "function") this.onFeatures = (l) => p.onFeatures!(l);
    if (typeof p.setThresholds === "function") this.setThresholds = (t) => p.setThresholds!(t);
  }

  /** Para CameraPreview (la busca por nombre). */
  get video(): HTMLVideoElement | undefined {
    return (this.primary as unknown as { video?: HTMLVideoElement }).video;
  }

  async start(): Promise<void> {
    await this.backup.start();
    try {
      await this.primary.start();
      this.primaryError = null;
    } catch (err) {
      this.primaryError = err as Error;
      console.warn("[core] la fuente principal de gestos no arrancó; sigue el respaldo", err);
    }
  }

  stop(): void {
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
}

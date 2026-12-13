// Módulo D · Fuente principal (MediaPipe) + respaldo oculto (teclado) a la vez.
// Plan B de la demo: si la mirada falla, alguien fuera de cámara sigue con flechas y Espacio.
// Si la cámara no arranca, no se cae la app: queda el respaldo.

import type { EyeTrackingEvent, GestureSource } from "../../contracts/index.ts";

type Progress = { gesture: import("../../contracts/index.ts").Gesture | null; value: number };

export class MergedGestureSource implements GestureSource {
  readonly kind: GestureSource["kind"];
  /** Último error al arrancar la fuente principal (null si anduvo). */
  primaryError: Error | null = null;
  /** Solo existe si la principal lo expone (A5): así useGestureProgress no sondea en vano. */
  readonly progress?: (now: number) => Progress;

  constructor(
    readonly primary: GestureSource,
    readonly backup: GestureSource,
  ) {
    this.kind = primary.kind;
    const p = primary as unknown as { progress?: (now: number) => Progress };
    if (typeof p.progress === "function") this.progress = (now) => p.progress!(now);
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

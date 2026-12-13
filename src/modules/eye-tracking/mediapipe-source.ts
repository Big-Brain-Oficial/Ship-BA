// Módulo A · Dueño: Integrante 1. ESQUELETO: andar la cámara, leer blendshapes y alimentar el detector.
// Usa @mediapipe/tasks-vision (Face Landmarker con outputFaceBlendshapes).
//
// TODO(Integrante 1):
//  - [ ] Confirmar el signo de "horizontal" con la cámara real (espejado).
//  - [ ] Suavizado exponencial (ya hay uno simple) y ajuste de dwell/blink.
//  - [ ] Pantalla de calibración (calibration.ts) y guardar umbrales.
//  - [ ] Respaldo con posición del iris (landmarks 468 y 473) si los blendshapes vienen ruidosos.
//  - [ ] Exponer las features para las barras de depuración del panel de pruebas.

import type { EyeTrackingEvent, GestureSource } from "../../contracts/index.ts";
import { GestureDetector, type EyeFeatures, type Thresholds } from "./gesture-detector.ts";
import { loadThresholds } from "./calibration.ts";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

type Blend = Record<string, number>;

/** Blendshapes → señales. Al mirar a un lado, un ojo mira "afuera" y el otro "adentro". */
export function featuresFromBlendshapes(b: Blend, facePresent: boolean): EyeFeatures {
  const g = (k: string): number => b[k] ?? 0;
  const horizontal =
    (g("eyeLookOutRight") + g("eyeLookInLeft") - (g("eyeLookOutLeft") + g("eyeLookInRight"))) / 2;
  return {
    horizontal,
    up: (g("eyeLookUpLeft") + g("eyeLookUpRight")) / 2,
    blink: (g("eyeBlinkLeft") + g("eyeBlinkRight")) / 2,
    facePresent,
  };
}

export class MediaPipeGestureSource implements GestureSource {
  readonly kind = "mediapipe" as const;
  private listeners = new Set<(e: EyeTrackingEvent) => void>();
  private featureListeners = new Set<(f: EyeFeatures) => void>();
  private detector: GestureDetector;
  private running = false;
  private faceWasPresent = true;
  private smooth: EyeFeatures = { horizontal: 0, up: 0, blink: 0, facePresent: false };
  readonly video: HTMLVideoElement;

  constructor(opts: { thresholds?: Thresholds; mirror?: boolean } = {}) {
    this.detector = new GestureDetector({ thresholds: opts.thresholds ?? loadThresholds() ?? undefined, source: "mediapipe" });
    this.video = document.createElement("video");
    this.video.playsInline = true;
    this.video.muted = true;
  }

  async start(): Promise<void> {
    const vision = await import("@mediapipe/tasks-vision");
    const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
    const landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
    });
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" } });
    this.video.srcObject = stream;
    await this.video.play();
    this.running = true;

    const loop = (): void => {
      if (!this.running) return;
      const now = performance.now();
      const res = landmarker.detectForVideo(this.video, now);
      const cats = res.faceBlendshapes?.[0]?.categories ?? [];
      const blend: Blend = Object.fromEntries(cats.map((c) => [c.categoryName, c.score]));
      const raw = featuresFromBlendshapes(blend, cats.length > 0);
      const a = 0.4; // suavizado
      this.smooth = {
        horizontal: (1 - a) * this.smooth.horizontal + a * raw.horizontal,
        up: (1 - a) * this.smooth.up + a * raw.up,
        blink: (1 - a) * this.smooth.blink + a * raw.blink,
        facePresent: raw.facePresent,
      };
      for (const l of this.featureListeners) l(this.smooth);

      if (raw.facePresent !== this.faceWasPresent) {
        this.faceWasPresent = raw.facePresent;
        this.emit({ type: "TRACKING", status: raw.facePresent ? "FACE_FOUND" : "FACE_LOST", timestamp: Date.now() });
      }
      const ev = this.detector.update(this.smooth, now);
      if (ev) this.emit({ ...ev, timestamp: Date.now() });
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    const stream = this.video.srcObject as MediaStream | null;
    stream?.getTracks().forEach((t) => t.stop());
  }

  subscribe(listener: (e: EyeTrackingEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Para las barras de depuración y la calibración. */
  onFeatures(listener: (f: EyeFeatures) => void): () => void {
    this.featureListeners.add(listener);
    return () => this.featureListeners.delete(listener);
  }

  private emit(e: EyeTrackingEvent): void {
    for (const l of this.listeners) l(e);
  }
}

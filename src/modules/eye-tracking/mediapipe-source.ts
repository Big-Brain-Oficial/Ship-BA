import type { EyeTrackingEvent, Gesture, GestureSource } from "../../contracts/index.ts";
import { DEFAULT_THRESHOLDS, GestureDetector, type EyeFeatures, type Thresholds } from "./gesture-detector.ts";
import { applySafetyMinimums, loadThresholds, loadUpSource, type CalibFeatures, type UpSource } from "./calibration.ts";
import { FacePresence } from "./face-presence.ts";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

export interface GestureProgress {
  gesture: Gesture | null;
  value: number;
}

const NO_PROGRESS: Readonly<GestureProgress> = Object.freeze({ gesture: null, value: 0 });
const PROGRESS_EXPIRY_MS = 150; // igual que MAX_FRAME_GAP_MS: el anillo no se apaga en una caída de fps

type Blend = Record<string, number>;
type Landmarker = Pick<import("@mediapipe/tasks-vision").FaceLandmarker, "detectForVideo" | "close">;

async function createLandmarker(): Promise<Landmarker> {
  const vision = await import("@mediapipe/tasks-vision");
  const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
  return vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
  });
}

const platform = {
  createVideo: () => document.createElement("video"),
  openCamera: () => navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" } }),
  createLandmarker,
};

interface CaptureSession {
  start?: Promise<void>;
  stream?: MediaStream;
  landmarker?: Landmarker;
  cancelFrame?: () => void;
}

/** Señales de la fuente: `up` es siempre la mirada; `brow` (browInnerUp) va aparte para la calibración. */
export type SourceFeatures = EyeFeatures & { brow: number };

/** UP nunca pide más que esto: con 0,4 (fábrica) o una calibración alta, mirar arriba o subir las cejas no llegaba. */
export const UP_MAX_THRESHOLD = 0.25;
const capUp = (t: Thresholds): Thresholds => ({ ...t, up: Math.min(t.up, UP_MAX_THRESHOLD) });
/** Lo que el detector ve como "arriba": lo que más se mueva entre cejas y mirada. */
export const upSignal = (f: { up: number; brow?: number }): number => Math.max(f.up, f.brow ?? 0);

const NO_FACE: SourceFeatures = { horizontal: 0, up: 0, blink: 0, brow: 0, facePresent: false };

/** Blendshapes → señales. El espejo solo se aplica a la vista previa. */
export function featuresFromBlendshapes(b: Blend, facePresent: boolean): SourceFeatures {
  const g = (k: string): number => b[k] ?? 0;
  const horizontal =
    (g("eyeLookOutRight") + g("eyeLookInLeft") - (g("eyeLookOutLeft") + g("eyeLookInRight"))) / 2;
  return {
    horizontal,
    up: (g("eyeLookUpLeft") + g("eyeLookUpRight")) / 2,
    blink: (g("eyeBlinkLeft") + g("eyeBlinkRight")) / 2,
    brow: g("browInnerUp"),
    facePresent,
  };
}

export class MediaPipeGestureSource implements GestureSource {
  readonly kind = "mediapipe" as const;
  private readonly listeners = new Set<(e: EyeTrackingEvent) => void>();
  private readonly featureListeners = new Set<(f: CalibFeatures) => void>();
  private readonly progressListeners = new Set<(gesture: Gesture | null, value: number) => void>();
  private detector: GestureDetector;
  private thresholds: Thresholds = DEFAULT_THRESHOLDS;
  /** Qué cuenta como "arriba" para el detector. Se relee al calibrar. */
  private upSource: UpSource = loadUpSource();
  private lastGestureFrameAt = -Infinity;
  private completedGesture: Gesture | null = null;
  private calibrating = false;
  private waitingForCenter = false;
  private session: CaptureSession | null = null;
  private presence = new FacePresence();
  private smooth = NO_FACE;
  private lastFrameValue = -1;
  private processedFrames = 0;
  readonly video: HTMLVideoElement;

  constructor(
    opts: { thresholds?: Thresholds; mirror?: boolean } = {},
    private readonly capture = platform,
  ) {
    const saved = loadThresholds();
    this.thresholds = capUp({ ...DEFAULT_THRESHOLDS, ...(opts.thresholds ?? (saved && applySafetyMinimums(saved).thresholds)) });
    this.detector = this.createDetector();
    this.video = capture.createVideo();
    this.video.playsInline = true;
    this.video.muted = true;
  }

  start(): Promise<void> {
    if (this.session?.start) return this.session.start;
    const session: CaptureSession = {};
    this.session = session;
    this.detector = this.createDetector();
    this.presence = new FacePresence();
    this.smooth = NO_FACE;
    this.lastFrameValue = -1;
    session.start = this.open(session);
    return session.start;
  }

  private async open(session: CaptureSession): Promise<void> {
    try {
      const stream = await this.capture.openCamera();
      if (this.session !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      session.stream = stream;

      const landmarker = await this.capture.createLandmarker();
      if (this.session !== session) {
        landmarker.close();
        return;
      }
      session.landmarker = landmarker;
      this.video.srcObject = stream;
      await this.video.play();
      if (this.session === session) this.scheduleFrame(session, landmarker);
    } catch (error) {
      if (this.session === session) {
        this.stop();
        throw error;
      }
    }
  }

  private scheduleFrame(session: CaptureSession, landmarker: Landmarker): void {
    const next = (now: number, frameValue: number): void => {
      if (this.session !== session) return;
      session.cancelFrame = undefined;
      try {
        if (this.video.readyState >= 2 && frameValue !== this.lastFrameValue) {
          this.lastFrameValue = frameValue;
          this.processFrame(session, landmarker, now);
        }
        if (this.session === session) this.scheduleFrame(session, landmarker);
      } catch (error) {
        if (this.session === session) this.stop();
        console.warn("[eye-tracking] Falló el procesamiento de cámara", error);
      }
    };
    if (typeof this.video.requestVideoFrameCallback === "function") {
      const id = this.video.requestVideoFrameCallback((now, frame) => next(now, frame.mediaTime));
      session.cancelFrame = () => this.video.cancelVideoFrameCallback(id);
    } else {
      const id = requestAnimationFrame((now) => {
        const { totalVideoFrames, droppedVideoFrames } = this.video.getVideoPlaybackQuality();
        const frames = totalVideoFrames - droppedVideoFrames;
        if (frames > 0) next(now, frames);
        else if (this.session === session) this.scheduleFrame(session, landmarker);
      });
      session.cancelFrame = () => cancelAnimationFrame(id);
    }
  }

  private processFrame(session: CaptureSession, landmarker: Landmarker, now: number): void {
    const res = landmarker.detectForVideo(this.video, now);
    this.processedFrames++;
    const cats = res.faceBlendshapes?.[0]?.categories ?? [];
    const blend: Blend = Object.fromEntries(cats.map((c) => [c.categoryName, c.score]));
    const raw = featuresFromBlendshapes(blend, cats.length > 0);
    const a = 0.4;
    this.smooth = {
      horizontal: (1 - a) * this.smooth.horizontal + a * raw.horizontal,
      up: (1 - a) * this.smooth.up + a * raw.up,
      blink: (1 - a) * this.smooth.blink + a * raw.blink,
      brow: (1 - a) * this.smooth.brow + a * raw.brow,
      facePresent: raw.facePresent,
    };
    for (const listener of this.featureListeners) {
      if (this.session !== session) return;
      listener(this.smooth);
    }

    const status = this.presence.update(raw.facePresent, now);
    if (status) this.emit(session, { type: "TRACKING", status, timestamp: Date.now() });
    if (this.session !== session || this.calibrating) return;
    if (this.waitingForCenter) {
      if (!raw.facePresent || this.detector.classify(this.forDetector(this.smooth)) !== null || this.detector.classify(this.forDetector(raw)) !== null) return;
      this.waitingForCenter = false;
    }
    const event = this.detector.update(this.forDetector(this.smooth), now);
    this.lastGestureFrameAt = now;
    this.completedGesture = event?.gesture ?? null;
    const progress = this.progress(now);
    this.notifyProgress(progress.gesture, progress.value);
    if (event && this.completedGesture === event.gesture) this.emit(session, { ...event, timestamp: Date.now() });
  }

  stop(): void {
    const session = this.session;
    if (!session) return;
    this.session = null;
    this.resetProgress();
    session.cancelFrame?.();
    this.video.pause();
    this.video.srcObject = null;
    session.stream?.getTracks().forEach((track) => track.stop());
    session.landmarker?.close();
  }

  setCalibrating(active: boolean, thresholds?: Thresholds): void {
    if (active === this.calibrating) return;
    this.calibrating = active;
    this.resetProgress();
    if (active) return;
    if (thresholds) this.thresholds = capUp(thresholds);
    this.upSource = loadUpSource();
    this.detector = this.createDetector();
    this.waitingForCenter = true;
  }

  setThresholds(t: Thresholds): void {
    this.thresholds = capUp(t);
    this.upSource = loadUpSource(); // al terminar de calibrar, sin recargar
    this.detector.setThresholds(this.thresholds);
    this.resetProgress();
  }

  getThresholds(): Thresholds {
    return { ...this.thresholds };
  }

  /** Reloj monotónico de Core. El avance se acredita solo al procesar un cuadro. */
  progress(now: number): GestureProgress {
    if (!this.session || this.calibrating || this.waitingForCenter ||
        !(now >= this.lastGestureFrameAt && now - this.lastGestureFrameAt <= PROGRESS_EXPIRY_MS)) return NO_PROGRESS;
    if (this.completedGesture) return { gesture: this.completedGesture, value: 1 };
    return this.detector.progress(this.lastGestureFrameAt);
  }

  private resetProgress(): void {
    this.lastGestureFrameAt = -Infinity;
    this.completedGesture = null;
    this.notifyProgress(null, 0);
  }

  onProgress(listener: (gesture: Gesture | null, value: number) => void): () => void {
    this.progressListeners.add(listener);
    return () => { this.progressListeners.delete(listener); };
  }

  private notifyProgress(gesture: Gesture | null, value: number): void {
    const session = this.session;
    for (const listener of this.progressListeners) {
      if (!session || this.session !== session) return;
      listener(gesture, value);
    }
  }

  getProcessedFrames(): number {
    return this.processedFrames;
  }

  subscribe(listener: (e: EyeTrackingEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Para las barras de diagnóstico y la calibración. */
  /** `brow` es opcional en la firma para que fuentes sin cejas (mocks) sigan sirviendo. */
  onFeatures(listener: (f: CalibFeatures) => void): () => void {
    this.featureListeners.add(listener);
    return () => this.featureListeners.delete(listener);
  }

  getUpSource(): UpSource {
    return this.upSource;
  }

  /** El detector ve como "arriba" el máximo entre cejas y mirada. onFeatures sigue mandando la mirada en `up`. */
  private forDetector(f: SourceFeatures): EyeFeatures {
    return { ...f, up: upSignal(f) };
  }

  private createDetector(): GestureDetector {
    return new GestureDetector({ thresholds: this.thresholds });
  }

  private emit(session: CaptureSession, event: EyeTrackingEvent): void {
    for (const listener of this.listeners) {
      if (this.session !== session) return;
      listener(event);
    }
  }
}

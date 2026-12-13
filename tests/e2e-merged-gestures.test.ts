// Plan B de la demo: MediaPipe + teclado a la vez; si la cámara no arranca, sigue el respaldo.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { EyeTrackingEvent, Gesture } from "../src/contracts/index.ts";
import { MergedGestureSource } from "../src/modules/core/merged-gestures.ts";
import { ScriptedGestureSource } from "../src/mocks/index.ts";
import { MediaPipeGestureSource } from "../src/modules/eye-tracking/mediapipe-source.ts";
import { DEFAULT_THRESHOLDS, type EyeFeatures, type Thresholds } from "../src/modules/eye-tracking/index.ts";

class FailingSource extends ScriptedGestureSource {
  override async start(): Promise<void> {
    throw new Error("sin permiso de cámara");
  }
}

class WithProgress extends ScriptedGestureSource {
  progress(_now: number): { gesture: Gesture | null; value: number } {
    return { gesture: "LEFT", value: 0.5 };
  }
}

test("llegan los gestos de las dos fuentes y se desuscribe de ambas", async () => {
  const camera = new ScriptedGestureSource();
  const keys = new ScriptedGestureSource();
  const merged = new MergedGestureSource(camera, keys);
  const got: EyeTrackingEvent[] = [];
  const off = merged.subscribe((e) => got.push(e));
  await merged.start();
  camera.gesture("LEFT");
  keys.gesture("UP");
  off();
  camera.gesture("RIGHT");
  assert.deepEqual(got.map((e) => (e.type === "GESTURE" ? e.gesture : e.status)), ["LEFT", "UP"]);
});

test("si la cámara no arranca, no se cae: queda el teclado", async () => {
  const keys = new ScriptedGestureSource();
  const merged = new MergedGestureSource(new FailingSource(), keys);
  const got: EyeTrackingEvent[] = [];
  merged.subscribe((e) => got.push(e));
  await merged.start();
  assert.equal(merged.primaryError?.message, "sin permiso de cámara");
  keys.gesture("BLINK_LONG");
  assert.equal(got.length, 1);
});

test("progress() solo existe si la fuente principal lo expone", () => {
  assert.equal(new MergedGestureSource(new ScriptedGestureSource(), new ScriptedGestureSource()).progress, undefined);
  const m = new MergedGestureSource(new WithProgress(), new ScriptedGestureSource());
  assert.deepEqual(m.progress?.(0), { gesture: "LEFT", value: 0.5 });
});

class Calibratable extends ScriptedGestureSource {
  thresholds: Thresholds | null = null;
  private feeds = new Set<(f: EyeFeatures) => void>();
  onFeatures(l: (f: EyeFeatures) => void): () => void {
    this.feeds.add(l);
    return () => this.feeds.delete(l);
  }
  setThresholds(t: Thresholds): void {
    this.thresholds = t;
  }
  frame(f: EyeFeatures): void {
    for (const l of this.feeds) l(f);
  }
}

test("calibración: reenvía onFeatures y setThresholds a la cámara", () => {
  const camera = new Calibratable();
  const merged = new MergedGestureSource(camera, new ScriptedGestureSource());
  assert.ok("onFeatures" in merged);
  const frames: EyeFeatures[] = [];
  const off = merged.onFeatures!((f) => frames.push(f));
  const f: EyeFeatures = { horizontal: 0.2, up: 0, blink: 0, facePresent: true };
  camera.frame(f);
  off();
  camera.frame(f);
  assert.deepEqual(frames, [f]);
  merged.setThresholds!(DEFAULT_THRESHOLDS);
  assert.deepEqual(camera.thresholds, DEFAULT_THRESHOLDS);
});

test("calibración: sin cámara calibrable, 'onFeatures' in no da true (la tecla C avisa en vez de romper)", () => {
  const merged = new MergedGestureSource(new ScriptedGestureSource(), new ScriptedGestureSource());
  assert.equal("onFeatures" in merged, false);
  assert.equal("setThresholds" in merged, false);
  assert.equal("progress" in merged, false);
});

// ---------- Anillo (A5) ----------
const center: EyeFeatures = { horizontal: 0, up: 0, blink: 0, facePresent: true };
const lookLeft: EyeFeatures = { horizontal: -0.8, up: 0, blink: 0, facePresent: true };
const eyesClosed: EyeFeatures = { horizontal: 0, up: 0, blink: 0.9, facePresent: true };

test("anillo: con onFeatures, el detector espejo se llena mientras se sostiene la mirada", async () => {
  const camera = new Calibratable();
  let t = 0;
  const merged = new MergedGestureSource(camera, new ScriptedGestureSource(), { thresholds: null, clock: () => t });
  await merged.start();
  assert.ok(merged.progress);
  camera.frame(center);
  assert.deepEqual(merged.progress!(t), { gesture: null, value: 0 });
  // Cuadros cada 50 ms: el detector descarta el candidato si hay huecos.
  for (; t <= 300; t += 50) camera.frame(lookLeft);
  assert.deepEqual(merged.progress!(300), { gesture: "LEFT", value: 0.5 }); // dwell por defecto: 600 ms
  for (; t <= 600; t += 50) camera.frame(lookLeft); // se confirma el gesto: hay que volver al centro
  assert.deepEqual(merged.progress!(t), { gesture: null, value: 0 });
});

test("anillo: el parpadeo largo usa su propio tiempo y el espejo no emite gestos", async () => {
  const camera = new Calibratable();
  let t = 0;
  const merged = new MergedGestureSource(camera, new ScriptedGestureSource(), { thresholds: null, clock: () => t });
  const got: EyeTrackingEvent[] = [];
  merged.subscribe((e) => got.push(e));
  await merged.start();
  for (; t <= 350; t += 50) camera.frame(eyesClosed);
  assert.deepEqual(merged.progress!(350), { gesture: "BLINK_LONG", value: 0.5 }); // 700 ms por defecto
  for (; t <= 800; t += 50) camera.frame(eyesClosed);
  assert.equal(got.length, 0);
});

test("anillo: calibrar actualiza también los umbrales del espejo", async () => {
  const camera = new Calibratable();
  let t = 0;
  const merged = new MergedGestureSource(camera, new ScriptedGestureSource(), { thresholds: null, clock: () => t });
  await merged.start();
  merged.setThresholds!({ ...DEFAULT_THRESHOLDS, left: -0.95 }); // -0.8 ya no alcanza
  camera.frame(lookLeft);
  t = 200;
  camera.frame(lookLeft);
  assert.deepEqual(merged.progress!(t), { gesture: null, value: 0 });
  assert.equal(camera.thresholds?.left, -0.95);
});

test("anillo: si la fuente expone onProgress, se usa ese y no el espejo", async () => {
  class Pushes extends Calibratable {
    push: ((gesture: Gesture | null, value: number) => void) | null = null;
    onProgress(l: (gesture: Gesture | null, value: number) => void): () => void {
      this.push = l;
      return () => (this.push = null);
    }
  }
  const camera = new Pushes();
  const merged = new MergedGestureSource(camera, new ScriptedGestureSource(), { thresholds: null });
  await merged.start();
  camera.push!("RIGHT", 0.7);
  camera.frame(lookLeft); // el espejo no debería intervenir
  assert.deepEqual(merged.progress!(0), { gesture: "RIGHT", value: 0.7 });
  merged.stop();
  assert.equal(camera.push, null);
});

test("con la MediaPipeGestureSource real: el anillo sale de su detector y setThresholds se aplica sin recargar", async () => {
  let onFrame: VideoFrameRequestCallback | null = null;
  let look = 0;
  const video = {
    readyState: 2,
    srcObject: null,
    play: async () => {},
    pause: () => {},
    requestVideoFrameCallback: (cb: VideoFrameRequestCallback) => ((onFrame = cb), 1),
    cancelVideoFrameCallback: () => {},
  };
  const camera = new MediaPipeGestureSource({ thresholds: DEFAULT_THRESHOLDS }, {
    createVideo: () => video as unknown as HTMLVideoElement,
    openCamera: async () => ({ getTracks: () => [] }) as unknown as MediaStream,
    createLandmarker: async () => ({
      detectForVideo: () => ({
        faceLandmarks: [],
        faceBlendshapes: [{ headIndex: 0, headName: "", categories: ["eyeLookOutLeft", "eyeLookInRight"].map((categoryName, index) => ({ categoryName, score: look, index, displayName: "" })) }],
        facialTransformationMatrixes: [],
      }),
      close: () => {},
    }),
  });
  const merged = new MergedGestureSource(camera, new ScriptedGestureSource());
  const gestures: string[] = [];
  merged.subscribe((e) => e.type === "GESTURE" && gestures.push(e.gesture));
  await merged.start();
  let t = 0;
  const run = (ms: number): void => {
    for (const end = t + ms; t < end; ) {
      t += 40;
      onFrame!(t, { mediaTime: t } as VideoFrameCallbackMetadata);
    }
  };

  look = 0.25; // no llega al umbral por defecto (0.35)
  run(1000);
  assert.deepEqual(merged.progress!(t), { gesture: null, value: 0 });
  assert.deepEqual(gestures, []);

  merged.setThresholds!({ ...DEFAULT_THRESHOLDS, left: -0.15 }); // lo que hace App.tsx al terminar de calibrar
  run(320);
  const p = merged.progress!(t);
  assert.equal(p.gesture, "LEFT");
  assert.ok(p.value > 0.3 && p.value < 0.7, `valor ${p.value}`);
  run(400);
  assert.deepEqual(gestures, ["LEFT"]);
  merged.stop();
});

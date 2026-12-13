// Plan B de la demo: MediaPipe + teclado a la vez; si la cámara no arranca, sigue el respaldo.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { EyeTrackingEvent, Gesture } from "../src/contracts/index.ts";
import { MergedGestureSource } from "../src/modules/core/merged-gestures.ts";
import { ScriptedGestureSource } from "../src/mocks/index.ts";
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
  camera.frame(lookLeft); // arranca el candidato
  t = 200;
  camera.frame(lookLeft);
  assert.deepEqual(merged.progress!(t), { gesture: "LEFT", value: 0.5 }); // dwell por defecto: 400 ms
  t = 400;
  camera.frame(lookLeft); // se confirma el gesto: hay que volver al centro
  assert.deepEqual(merged.progress!(t), { gesture: null, value: 0 });
});

test("anillo: el parpadeo largo usa su propio tiempo y el espejo no emite gestos", async () => {
  const camera = new Calibratable();
  let t = 0;
  const merged = new MergedGestureSource(camera, new ScriptedGestureSource(), { thresholds: null, clock: () => t });
  const got: EyeTrackingEvent[] = [];
  merged.subscribe((e) => got.push(e));
  await merged.start();
  camera.frame(eyesClosed);
  t = 350;
  camera.frame(eyesClosed);
  assert.deepEqual(merged.progress!(t), { gesture: "BLINK_LONG", value: 0.5 }); // 700 ms por defecto
  t = 800;
  camera.frame(eyesClosed);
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
    push: ((p: { gesture: Gesture | null; value: number }) => void) | null = null;
    onProgress(l: (p: { gesture: Gesture | null; value: number }) => void): () => void {
      this.push = l;
      return () => (this.push = null);
    }
  }
  const camera = new Pushes();
  const merged = new MergedGestureSource(camera, new ScriptedGestureSource(), { thresholds: null });
  await merged.start();
  camera.push!({ gesture: "RIGHT", value: 0.7 });
  camera.frame(lookLeft); // el espejo no debería intervenir
  assert.deepEqual(merged.progress!(0), { gesture: "RIGHT", value: 0.7 });
  merged.stop();
  assert.equal(camera.push, null);
});

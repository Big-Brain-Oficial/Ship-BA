// Plan B de la demo: MediaPipe + teclado a la vez; si la cámara no arranca, sigue el respaldo.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { EyeTrackingEvent, Gesture } from "../src/contracts/index.ts";
import { MergedGestureSource } from "../src/modules/core/merged-gestures.ts";
import { ScriptedGestureSource } from "../src/mocks/index.ts";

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

import { test } from "node:test";
import assert from "node:assert/strict";
import { GestureDetector, type EyeFeatures } from "../src/modules/eye-tracking/gesture-detector.ts";
import { computeThresholds } from "../src/modules/eye-tracking/calibration.ts";

const center: EyeFeatures = { horizontal: 0, up: 0, blink: 0, facePresent: true };
const left: EyeFeatures = { ...center, horizontal: -0.6 };
const closed: EyeFeatures = { ...center, blink: 0.9 };

/** Simula cuadros cada 33 ms y devuelve los gestos emitidos. */
function feed(d: GestureDetector, frames: [EyeFeatures, number][], start = 0): string[] {
  const out: string[] = [];
  let t = start;
  for (const [f, ms] of frames) {
    for (let elapsed = 0; elapsed < ms; elapsed += 33) {
      const ev = d.update(f, t);
      if (ev) out.push(ev.gesture);
      t += 33;
    }
  }
  return out;
}

test("una mirada sostenida 400 ms emite un solo gesto", () => {
  const d = new GestureDetector();
  assert.deepEqual(feed(d, [[left, 1200]]), ["LEFT"]);
});

test("una mirada corta no emite nada", () => {
  const d = new GestureDetector();
  assert.deepEqual(feed(d, [[left, 250], [center, 300]]), []);
});

test("hay que volver al centro antes del siguiente gesto", () => {
  const d = new GestureDetector();
  assert.deepEqual(feed(d, [[left, 600], [center, 800], [left, 600]]), ["LEFT", "LEFT"]);
});

test("parpadeo natural no cuenta; parpadeo largo sí", () => {
  const d = new GestureDetector();
  assert.deepEqual(feed(d, [[closed, 200], [center, 800], [closed, 900]]), ["BLINK_LONG"]);
});

test("sin cara no hay gestos", () => {
  const d = new GestureDetector();
  assert.deepEqual(feed(d, [[{ ...left, facePresent: false }, 1000]]), []);
});

test("calibración: umbral al 55% entre reposo y extremo", () => {
  const t = computeThresholds({
    neutral: [center],
    left: [{ ...center, horizontal: -1 }],
    right: [{ ...center, horizontal: 1 }],
    up: [{ ...center, up: 1 }],
    blink: [{ ...center, blink: 1 }],
  });
  assert.ok(Math.abs(t.left + 0.55) < 1e-9);
  assert.ok(Math.abs(t.right - 0.55) < 1e-9);
  assert.ok(Math.abs(t.up - 0.55) < 1e-9);
});

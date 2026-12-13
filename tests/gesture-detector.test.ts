import { test } from "node:test";
import assert from "node:assert/strict";
import { GestureDetector, type EyeFeatures } from "../src/modules/eye-tracking/gesture-detector.ts";
import { computeThresholds } from "../src/modules/eye-tracking/calibration.ts";

const center: EyeFeatures = { horizontal: 0, up: 0, blink: 0, facePresent: true };
const left: EyeFeatures = { ...center, horizontal: -0.6 };
const right: EyeFeatures = { ...center, horizontal: 0.6 };
const up: EyeFeatures = { ...center, up: 0.8 };
const closed: EyeFeatures = { ...center, blink: 0.9 };
const noFace: EyeFeatures = { ...center, facePresent: false };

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

test("una mirada sostenida 600 ms emite un solo gesto", () => {
  const d = new GestureDetector();
  assert.deepEqual(feed(d, [[left, 1200]]), ["LEFT"]);
});

test("una mirada corta no emite nada", () => {
  const d = new GestureDetector();
  assert.deepEqual(feed(d, [[left, 250], [center, 300]]), []);
});

test("hay que volver al centro antes del siguiente gesto", () => {
  const d = new GestureDetector();
  assert.deepEqual(feed(d, [[left, 700], [center, 900], [left, 700]]), ["LEFT", "LEFT"]);
});

test("parpadeo natural no cuenta; parpadeo largo sí", () => {
  const d = new GestureDetector();
  assert.deepEqual(feed(d, [[closed, 200], [center, 800], [closed, 900]]), ["BLINK_LONG"]);
});

test("sin cara no hay gestos", () => {
  const d = new GestureDetector();
  assert.deepEqual(feed(d, [[{ ...left, facePresent: false }, 1000]]), []);
});

for (const fps of [25, 30]) {
  test(`los cuatro gestos se emiten una vez y en el primer cuadro habilitado a ${fps} FPS`, () => {
    const cases = [
      { features: left, gesture: "LEFT", duration: 600 },
      { features: right, gesture: "RIGHT", duration: 600 },
      { features: up, gesture: "UP", duration: 600 },
      { features: { ...left, up: up.up, blink: closed.blink }, gesture: "BLINK_LONG", duration: 700 },
    ];

    for (const { features, gesture, duration } of cases) {
      const d = new GestureDetector();
      const firstEligibleFrame = Math.ceil((duration * fps) / 1000);
      const emissions: Array<{ gesture: string; frame: number }> = [];
      for (let frame = 0; frame <= fps * 2; frame++) {
        const event = d.update(features, (frame * 1000) / fps);
        if (event) emissions.push({ gesture: event.gesture, frame });
      }
      assert.deepEqual(emissions, [{ gesture, frame: firstEligibleFrame }]);
    }
  });
}

test("el ruido y los cambios de gesto cortan la evidencia anterior", () => {
  const d = new GestureDetector();
  assert.deepEqual(feed(d, [[left, 390], [right, 390], [up, 390], [center, 33], [up, 390]]), []);
});

test("la espera entre gestos debe terminar antes de contar una nueva mirada", () => {
  const d = new GestureDetector();
  for (let now = 0; now < 600; now += 40) assert.equal(d.update(left, now), null);
  assert.equal(d.update(left, 600)?.gesture, "LEFT");
  assert.equal(d.update(center, 640), null);
  for (let now = 680; now < 1500; now += 40) assert.equal(d.update(right, now), null);
  for (let now = 1500; now < 2100; now += 40) assert.equal(d.update(right, now), null);
  assert.equal(d.update(right, 2100)?.gesture, "RIGHT");
});

test("una pérdida breve de cara no rearma una mirada sostenida", () => {
  const d = new GestureDetector();
  const emissions: string[] = [];
  for (let now = 0; now <= 2640; now += 40) {
    const event = d.update(now === 1320 ? noFace : left, now);
    if (event) emissions.push(event.gesture);
  }
  assert.deepEqual(emissions, ["LEFT"]);
});

test("perder la cara cancela de inmediato el cierre en curso", () => {
  const d = new GestureDetector();
  for (let now = 0; now <= 680; now += 40) assert.equal(d.update(closed, now), null);
  assert.equal(d.update(noFace, 720), null);
  for (let now = 760; now < 1460; now += 40) assert.equal(d.update(closed, now), null);
  assert.equal(d.update(closed, 1460)?.gesture, "BLINK_LONG");
});

test("ojos cerrados en 0 y 720 ms sin cuadros intermedios no emiten BLINK_LONG", () => {
  const d = new GestureDetector();
  assert.equal(d.update(closed, 0), null);
  assert.equal(d.update(closed, 720), null);
});

test("un hueco de 140 ms no reinicia el gesto; uno de 200 ms sí", () => {
  for (const [gap, expected] of [[140, "LEFT"], [200, null]] as const) {
    const d = new GestureDetector();
    for (let now = 0; now <= 480; now += 40) assert.equal(d.update(left, now), null);
    // Cuadro después del hueco: con 140 ms ya pasaron 620 ms sostenidos y se emite.
    assert.equal(d.update(left, 480 + gap)?.gesture ?? null, expected, `hueco de ${gap} ms`);
  }
});

test("el límite es 150 ms exactos: 151 ms reinicia la mirada", () => {
  for (const gap of [150, 151]) {
    const d = new GestureDetector();
    for (let now = 0; now <= 480; now += 40) assert.equal(d.update(left, now), null);
    assert.equal(d.update(left, 480 + gap)?.gesture ?? null, gap === 150 ? "LEFT" : null);
  }
});

test("un hueco de 200 ms reinicia la cuenta: el gesto sale 600 ms después del hueco", () => {
  const d = new GestureDetector();
  for (let now = 0; now <= 400; now += 40) assert.equal(d.update(left, now), null);
  const out: number[] = [];
  for (let now = 600; now <= 1400; now += 40) if (d.update(left, now)) out.push(now);
  assert.deepEqual(out, [1200]);
});

test("cambiar los umbrales invalida la evidencia acumulada", () => {
  const d = new GestureDetector();
  for (let now = 0; now < 600; now += 40) assert.equal(d.update(left, now), null);
  d.setThresholds({ left: -0.4, right: 0.4, up: 0.5, blink: 0.6 });
  for (let now = 600; now < 1200; now += 40) assert.equal(d.update(left, now), null);
  assert.equal(d.update(left, 1200)?.gesture, "LEFT");
});

test("el evento tiene timestamp de época y confianza dentro del contrato", () => {
  const d = new GestureDetector();
  for (let now = 0; now < 600; now += 40) d.update(left, now);
  const before = Date.now();
  const event = d.update(left, 600);
  assert.ok(event);
  assert.equal(event.type, "GESTURE");
  assert.equal(event.source, "mediapipe");
  assert.ok(event.timestamp >= before && event.timestamp <= Date.now());
  assert.ok(event.confidence >= 0 && event.confidence <= 1);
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

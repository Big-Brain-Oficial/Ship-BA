import { test } from "node:test";
import assert from "node:assert/strict";
import type { EyeFeatures } from "../src/modules/eye-tracking/gesture-detector.ts";
import {
  CALIBRATION_STEPS,
  CALIBRATION_TOTAL_MS,
  SETTLE_MS,
  computeThresholds,
  createSampler,
  emptySamples,
  stepAt,
  validateSamples,
  barPercent,
  type CalibrationSamples,
} from "../src/modules/eye-tracking/calibration.ts";

const center: EyeFeatures = { horizontal: 0.02, up: 0.1, blink: 0.1, facePresent: true };
const byTarget: Record<string, EyeFeatures> = {
  center,
  left: { ...center, horizontal: -0.6 },
  right: { ...center, horizontal: 0.6 },
  up: { ...center, up: 0.7 },
  none: { ...center, blink: 0.9 },
};

/** Persona ideal: hace lo que pide cada paso, cuadros cada 33 ms. */
function simulate(person: (elapsed: number) => EyeFeatures): CalibrationSamples {
  const s = createSampler();
  for (let t = 0; t < CALIBRATION_TOTAL_MS + 500; t += 33) s.add(person(t), t);
  return s.samples();
}
const obedient = (t: number): EyeFeatures => byTarget[stepAt(t).step.target]!;

test("el guion dura unos 20 s y respeta los tiempos pedidos", () => {
  assert.ok(CALIBRATION_TOTAL_MS >= 15000 && CALIBRATION_TOTAL_MS <= 20000);
  const dur = (id: string) => CALIBRATION_STEPS.find((s) => s.id === id)!.durationMs;
  assert.equal(dur("center"), 3000);
  assert.equal(dur("left"), 2000);
  assert.equal(dur("right"), 2000);
  assert.equal(dur("up"), 2000);
  assert.equal(CALIBRATION_STEPS.filter((s) => s.bucket === "blink").length, 2);
});

test("stepAt cambia de paso justo en el borde", () => {
  assert.equal(stepAt(0).step.id, "prep");
  assert.equal(stepAt(2999).step.id, "prep");
  assert.equal(stepAt(3000).step.id, "center");
  assert.equal(stepAt(3000).inStepMs, 0);
  assert.equal(stepAt(4500).stepProgress, 0.5);
  assert.equal(stepAt(6000).step.id, "left");
  assert.equal(stepAt(-10).index, 0);
});

test("stepAt marca terminado al final", () => {
  assert.equal(stepAt(CALIBRATION_TOTAL_MS - 1).done, false);
  const end = stepAt(CALIBRATION_TOTAL_MS);
  assert.equal(end.done, true);
  assert.equal(end.totalProgress, 1);
});

test("el muestreador descarta la preparación y la transición", () => {
  const s = createSampler();
  assert.equal(s.add(center, 1000), null); // prep
  assert.equal(s.add(center, 3000 + SETTLE_MS - 1), null); // los ojos viajando
  assert.equal(s.add(center, 3000 + SETTLE_MS), "neutral");
  assert.equal(s.samples().neutral.length, 1);
});

test("el muestreador ignora cuadros sin cara", () => {
  const s = createSampler();
  assert.equal(s.add({ ...center, facePresent: false }, 4000), null);
  assert.equal(s.samples().neutral.length, 0);
});

test("en los parpadeos solo muestrea las ventanas de ojos cerrados", () => {
  const s = createSampler();
  for (let t = 0; t < CALIBRATION_TOTAL_MS; t += 33) {
    const bucket = s.add(obedient(t), t);
    const st = stepAt(t);
    if (st.step.id.startsWith("open")) assert.equal(bucket, null);
  }
  const blink = s.samples().blink;
  assert.ok(blink.length > 0);
  assert.ok(blink.every((f) => f.blink === 0.9));
});

test("el muestreador no guarda referencias al cuadro original", () => {
  const s = createSampler();
  const f = { ...center };
  s.add(f, 4000);
  f.horizontal = 99;
  assert.equal(s.samples().neutral[0]!.horizontal, 0.02);
});

test("recorrido completo → umbrales entre el reposo y cada extremo", () => {
  const samples = simulate(obedient);
  const check = validateSamples(samples);
  assert.ok(check.ok, check.errors.join("; "));
  assert.deepEqual(check.warnings, []);
  const t = computeThresholds(samples);
  assert.ok(t.left < center.horizontal && t.left > -0.6);
  assert.ok(t.right > center.horizontal && t.right < 0.6);
  assert.ok(t.up > center.up && t.up < 0.7);
  assert.ok(t.blink > center.blink && t.blink < 0.9);
});

test("sin cara casi todo el tiempo → error por pocas muestras", () => {
  const samples = simulate((t) => ({ ...obedient(t), facePresent: t < 4000 }));
  const check = validateSamples(samples);
  assert.equal(check.ok, false);
  assert.ok(check.errors.some((e) => e.includes("izquierda")));
});

test("detecta el signo horizontal invertido", () => {
  const samples = simulate((t) => {
    const f = obedient(t);
    return { ...f, horizontal: -f.horizontal };
  });
  const check = validateSamples(samples);
  assert.equal(check.ok, false);
  assert.equal(check.horizontalInverted, true);
});

test("si no mueve los ojos, no valida", () => {
  const samples = simulate(() => center);
  assert.equal(validateSamples(samples).ok, false);
});

test("muestras vacías no validan", () => {
  assert.equal(validateSamples(emptySamples()).ok, false);
});

test("barPercent ubica, recorta y no rompe con rangos raros", () => {
  assert.equal(barPercent(0, -1, 1), 50);
  assert.equal(barPercent(-1, -1, 1), 0);
  assert.equal(barPercent(0.25, 0, 1), 25);
  assert.equal(barPercent(5, 0, 1), 100);
  assert.equal(barPercent(-5, 0, 1), 0);
  assert.equal(barPercent(Number.NaN, 0, 1), 0);
  assert.equal(barPercent(0.5, 1, 1), 0);
});

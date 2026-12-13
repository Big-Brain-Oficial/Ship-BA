import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_THRESHOLDS, type EyeFeatures } from "../src/modules/eye-tracking/gesture-detector.ts";
import {
  BROW_TRIAL_STEPS,
  CALIBRATION_STEPS,
  COUNTDOWN_MS,
  DONE_MS,
  SETTLE_MS,
  applySafetyMinimums,
  barPercent,
  buildSteps,
  createSampler,
  emptySamples,
  finishCalibration,
  mergeSamples,
  stepAt,
  stepsForRetry,
  totalMs,
  trimBlink,
  type CalibFeatures,
  type CalibrationSamples,
  type CalibrationStep,
} from "../src/modules/eye-tracking/calibration.ts";

const center: EyeFeatures = { horizontal: 0.02, up: 0.1, blink: 0.1, facePresent: true };
const pose: Record<string, EyeFeatures> = {
  neutral: center,
  left: { ...center, horizontal: -0.6 },
  right: { ...center, horizontal: 0.6 },
  up: { ...center, up: 0.7 },
  blink: { ...center, blink: 0.9 },
};

/** Persona que hace lo que pide cada paso (solo mientras está activo), cuadros cada 33 ms. */
function simulate(
  steps: readonly CalibrationStep[] = CALIBRATION_STEPS,
  person: (t: number, step: CalibrationStep) => CalibFeatures = (t, st) =>
    stepAt(t, steps).phase === "active" ? pose[st.bucket]! : center,
): CalibrationSamples {
  const s = createSampler(steps);
  for (let t = 0; t < totalMs(steps) + 500; t += 33) s.add(person(t, stepAt(t, steps).step), t);
  return s.samples();
}

// ---------- Guion ----------

test("el guion respeta los tiempos pedidos y tiene 2 parpadeos", () => {
  const dur = (id: string) => CALIBRATION_STEPS.find((s) => s.id === id)!.durationMs;
  assert.equal(dur("center"), 3000);
  assert.equal(dur("left"), 2000);
  assert.equal(dur("right"), 2000);
  assert.equal(dur("up"), 2000);
  assert.equal(CALIBRATION_STEPS.filter((s) => s.bucket === "blink").length, 2);
  for (const s of CALIBRATION_STEPS) assert.match(s.text, /^[A-ZÁÉÍÓÚ¡ ]+$/, "texto en mayúsculas con verbo");
});

test("cada paso arranca con cuenta regresiva 3-2-1, sigue activo y termina en verde", () => {
  assert.equal(stepAt(0).phase, "countdown");
  assert.equal(stepAt(0).countdown, 3);
  assert.equal(stepAt(1000).countdown, 2);
  assert.equal(stepAt(2999).countdown, 1);
  assert.equal(stepAt(COUNTDOWN_MS).phase, "active");
  assert.equal(stepAt(COUNTDOWN_MS).inPhaseMs, 0);
  assert.equal(stepAt(COUNTDOWN_MS + 1500).phaseProgress, 0.5);
  assert.equal(stepAt(COUNTDOWN_MS + 3000).phase, "done");
  const nextStart = COUNTDOWN_MS + 3000 + DONE_MS;
  assert.equal(stepAt(nextStart).step.id, "left");
  assert.equal(stepAt(nextStart).phase, "countdown");
  assert.equal(stepAt(-10).index, 0);
});

test("stepAt marca terminado al final", () => {
  const total = totalMs(CALIBRATION_STEPS);
  assert.equal(stepAt(total - 1).finished, false);
  const end = stepAt(total);
  assert.equal(end.finished, true);
  assert.equal(end.totalProgress, 1);
});

test("modo cejas: el paso de arriba pasa a SUBÍ LAS CEJAS y el centro mide cejas", () => {
  const steps = buildSteps("brow");
  const up = steps.find((s) => s.bucket === "up")!;
  assert.equal(up.text, "SUBÍ LAS CEJAS");
  assert.equal(up.useBrow, true);
  assert.equal(steps.find((s) => s.bucket === "neutral")!.useBrow, true);
});

test("repetir un paso corre solo ese paso (parpadeo = los dos)", () => {
  assert.deepEqual(stepsForRetry("left").map((s) => s.id), ["left"]);
  assert.deepEqual(stepsForRetry("blink").map((s) => s.id), ["blink1", "blink2"]);
  assert.deepEqual(stepsForRetry("up", "brow").map((s) => s.id), ["center", "brow"]);
});

// ---------- Muestreo ----------

test("solo muestrea en la fase activa, después del arranque", () => {
  const s = createSampler();
  assert.equal(s.add(center, 1000), null); // cuenta regresiva
  assert.equal(s.add(center, COUNTDOWN_MS + SETTLE_MS - 1), null); // los ojos viajando
  assert.equal(s.add(center, COUNTDOWN_MS + SETTLE_MS), "neutral");
  assert.equal(s.add(center, COUNTDOWN_MS + 3000 + 100), null); // verde
  assert.equal(s.samples().neutral.length, 1);
});

test("ignora cuadros sin cara y no guarda referencias", () => {
  const s = createSampler();
  assert.equal(s.add({ ...center, facePresent: false }, 4000), null);
  const f = { ...center };
  s.add(f, 4000);
  f.horizontal = 99;
  assert.equal(s.samples().neutral[0]!.horizontal, 0.02);
});

test("con cejas: usa browInnerUp como up y salta cuadros sin esa señal", () => {
  const s = createSampler(BROW_TRIAL_STEPS);
  const t = COUNTDOWN_MS + SETTLE_MS;
  assert.equal(s.add(center, t), null);
  assert.equal(s.add({ ...center, brow: 0.05 }, t), "neutral");
  assert.equal(s.samples().neutral[0]!.up, 0.05);
  assert.equal("brow" in s.samples().neutral[0]!, false);
});

test("mergeSamples solo pisa los baldes nuevos", () => {
  const base = { ...emptySamples(), neutral: [center], left: [pose.left!] };
  const next = { ...emptySamples(), left: [pose.right!] };
  const m = mergeSamples(base, next);
  assert.deepEqual(m.neutral, [center]);
  assert.deepEqual(m.left, [pose.right]);
});

test("trimBlink descarta los cuadros con ojos ya abiertos", () => {
  const s = { ...emptySamples(), neutral: [center], blink: [pose.blink!, pose.blink!, center, { ...center, blink: 0.3 }] };
  assert.deepEqual(trimBlink(s).blink.map((f) => f.blink), [0.9, 0.9]);
});

// ---------- Mínimos de seguridad ----------

test("umbral más cerca de 0 que 0.15 → valor de fábrica y repetir", () => {
  // Los valores reales que dieron en la notebook.
  const { thresholds, replaced } = applySafetyMinimums({ left: -0.425, right: 0.169, up: 0.045, blink: 0.263 });
  assert.deepEqual(replaced, ["up"]);
  assert.equal(thresholds.up, DEFAULT_THRESHOLDS.up);
  assert.equal(thresholds.left, -0.425);
  assert.equal(thresholds.right, 0.169);
});

test("left necesita ser menor que -0.15; NaN también vuelve al de fábrica", () => {
  const { replaced } = applySafetyMinimums({ left: -0.1, right: 0.14, up: Number.NaN, blink: 0.5 });
  assert.deepEqual(replaced, ["left", "right", "up"]);
});

// ---------- Resultado ----------

test("recorrido completo → umbrales entre el reposo y cada extremo", () => {
  const r = finishCalibration(simulate());
  assert.ok(r.ok, r.errors.join("; "));
  assert.deepEqual(r.retry, []);
  assert.ok(r.thresholds.left < 0 && r.thresholds.left > -0.6);
  assert.ok(r.thresholds.right > 0.15 && r.thresholds.right < 0.6);
  assert.ok(r.thresholds.up > 0.15 && r.thresholds.up < 0.7);
  assert.ok(r.thresholds.blink > 0.15 && r.thresholds.blink < 0.9);
});

test("parpadeo que abre antes de tiempo igual da un umbral alto", () => {
  const steps = CALIBRATION_STEPS;
  const samples = simulate(steps, (t, st) => {
    const now = stepAt(t, steps);
    if (now.phase !== "active") return center;
    if (st.bucket === "blink") return now.inPhaseMs < 1200 ? pose.blink! : center; // abre a los 1,2 s
    return pose[st.bucket]!;
  });
  const r = finishCalibration(samples);
  assert.ok(r.thresholds.blink > 0.45, `blink ${r.thresholds.blink}`);
});

test("si arriba casi no se mueve: valor de fábrica, repetir y ofrecer cejas", () => {
  const samples = simulate(CALIBRATION_STEPS, (t, st) =>
    stepAt(t).phase === "active" && st.bucket !== "up" ? pose[st.bucket]! : center,
  );
  const r = finishCalibration(samples);
  assert.ok(r.ok);
  assert.deepEqual(r.retry, ["up"]);
  assert.equal(r.thresholds.up, DEFAULT_THRESHOLDS.up);
  assert.equal(r.offerBrow, true);
  assert.equal(finishCalibration(samples, "brow").offerBrow, false);
});

test("prueba de cejas reemplaza arriba con browInnerUp", () => {
  const trial = simulate(BROW_TRIAL_STEPS, (t, st) => {
    const active = stepAt(t, BROW_TRIAL_STEPS).phase === "active";
    return { ...center, brow: active && st.bucket === "up" ? 0.8 : 0.05 };
  });
  const merged = mergeSamples(simulate(), trial);
  const r = finishCalibration(merged, "brow");
  assert.deepEqual(r.retry, []);
  assert.ok(r.thresholds.up > 0.4 && r.thresholds.up < 0.8);
});

test("sin cara en un paso: ese gesto va a repetir, no se pierde todo", () => {
  const samples = simulate(CALIBRATION_STEPS, (t, st) => {
    const f = stepAt(t).phase === "active" ? pose[st.bucket]! : center;
    return { ...f, facePresent: st.bucket !== "left" };
  });
  const r = finishCalibration(samples);
  assert.ok(r.ok);
  assert.deepEqual(r.retry, ["left"]);
  assert.equal(r.thresholds.left, DEFAULT_THRESHOLDS.left);
});

test("sin centro no se puede guardar", () => {
  const r = finishCalibration(emptySamples());
  assert.equal(r.ok, false);
});

test("detecta el signo horizontal invertido", () => {
  const samples = simulate(CALIBRATION_STEPS, (t, st) => {
    const f = stepAt(t).phase === "active" ? pose[st.bucket]! : center;
    return { ...f, horizontal: -f.horizontal };
  });
  const r = finishCalibration(samples);
  assert.equal(r.ok, false);
  assert.equal(r.horizontalInverted, true);
});

test("barPercent ubica, recorta y no rompe con rangos raros", () => {
  assert.equal(barPercent(0, -1, 1), 50);
  assert.equal(barPercent(0.25, 0, 1), 25);
  assert.equal(barPercent(5, 0, 1), 100);
  assert.equal(barPercent(-5, 0, 1), 0);
  assert.equal(barPercent(Number.NaN, 0, 1), 0);
  assert.equal(barPercent(0.5, 1, 1), 0);
});

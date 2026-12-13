import assert from "node:assert/strict";
import { test } from "node:test";
import { initialState, reduce, type CoreState, type ReducerContext } from "../src/modules/core/state-machine.ts";
import { FacePresence } from "../src/modules/eye-tracking/face-presence.ts";

test("un cuadro de 40 ms sin cara no cambia el seguimiento", () => {
  const presence = new FacePresence();

  assert.equal(presence.update(true, 0), null);
  assert.equal(presence.update(false, 40), null);
  assert.equal(presence.update(true, 80), null);
  assert.equal(presence.update(true, 540), null);
});

test("la ausencia emite FACE_LOST una vez al alcanzar 500 ms", () => {
  const presence = new FacePresence();

  assert.equal(presence.update(false, 0), null);
  assert.equal(presence.update(false, 499), null);
  assert.equal(presence.update(false, 500), "FACE_LOST");
  assert.equal(presence.update(false, 501), null);
  assert.equal(presence.update(false, 5000), null);
});

test("la recuperación emite FACE_FOUND una vez en el primer cuadro que supera 500 ms", () => {
  const presence = new FacePresence();
  presence.update(false, 0);
  assert.equal(presence.update(false, 500), "FACE_LOST");

  assert.equal(presence.update(true, 600), null);
  assert.equal(presence.update(true, 1099), null);
  assert.equal(presence.update(true, 1101), "FACE_FOUND");
  assert.equal(presence.update(true, 1200), null);
});

test("las oscilaciones reinician el plazo en ambas direcciones", () => {
  const presence = new FacePresence();

  assert.equal(presence.update(false, 0), null);
  assert.equal(presence.update(true, 499), null);
  assert.equal(presence.update(false, 500), null);
  assert.equal(presence.update(false, 999), null);
  assert.equal(presence.update(false, 1000), "FACE_LOST");
  assert.equal(presence.update(true, 1100), null);
  assert.equal(presence.update(false, 1599), null);
  assert.equal(presence.update(true, 1600), null);
  assert.equal(presence.update(true, 2099), null);
  assert.equal(presence.update(true, 2100), "FACE_FOUND");
});

test("una instancia nueva empieza con presencia y una espera propia", () => {
  const previous = new FacePresence();
  previous.update(false, 0);
  assert.equal(previous.update(false, 500), "FACE_LOST");
  previous.update(true, 600);

  const presence = new FacePresence();
  assert.equal(presence.update(true, 1000), null);
  assert.equal(presence.update(true, 1100), null);
  assert.equal(presence.update(false, 1200), null);
  assert.equal(presence.update(false, 1699), null);
  assert.equal(presence.update(false, 1700), "FACE_LOST");
});

test("una pérdida estable pausa una vez y recuperar la cara exige confirmación para reanudar", () => {
  const ctx: ReducerContext = {
    now: () => 2000,
    newId: (prefix) => `${prefix}-1`,
    quickHelp: [],
    frequent: [],
    pageSize: 2,
    resetAfterMs: 1500,
    maxTurns: 6,
    desktopEnabled: true,
  };
  const taskId = "task-1";
  let state: CoreState = { ...initialState(), phase: "Executing", taskId };
  const presence = new FacePresence();

  function track(present: boolean, timestamp: number) {
    const status = presence.update(present, timestamp);
    if (status === null) return [];

    const transition = reduce(state, { type: "TRACKING", event: { type: "TRACKING", status, timestamp } }, ctx);
    state = transition.state;
    return transition.effects;
  }

  assert.deepEqual(track(false, 0), []);
  assert.deepEqual(track(false, 499), []);
  assert.deepEqual(track(false, 500), [{ type: "PAUSE_TASK", taskId }]);
  assert.deepEqual(track(false, 501), []);
  state = reduce(state, {
    type: "EXECUTION",
    event: { taskId, status: "PAUSED", progress: 0.5, message: "", timestamp: 502 },
  }, ctx).state;

  assert.deepEqual(track(true, 600), []);
  assert.deepEqual(track(true, 1100), []);
  assert.equal(state.faceLost, false);
  assert.equal(state.execution?.status, "PAUSED");

  const resumed = reduce(state, {
    type: "GESTURE",
    event: { type: "GESTURE", gesture: "BLINK_LONG", timestamp: 1800, confidence: 1, source: "mock" },
  }, ctx);
  assert.deepEqual(resumed.effects, [{ type: "RESUME_TASK", taskId }]);
});

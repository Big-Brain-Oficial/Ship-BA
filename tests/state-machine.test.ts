import { test } from "node:test";
import assert from "node:assert/strict";
import type { Gesture, IntentOption } from "../src/contracts/index.ts";
import { initialState, reduce, type CoreEvent, type CoreState, type Effect, type ReducerContext } from "../src/modules/core/state-machine.ts";
import { FREQUENT, QUICK_HELP } from "../src/modules/communication/phrases.ts";

const ctx: ReducerContext = {
  now: () => 1000,
  newId: (p) => `${p}-1`,
  quickHelp: QUICK_HELP,
  frequent: FREQUENT,
  pageSize: 2,
  resetAfterMs: 1500,
  maxTurns: 6,
  desktopEnabled: true,
};

const g = (gesture: Gesture): CoreEvent => ({
  type: "GESTURE",
  event: { type: "GESTURE", gesture, timestamp: 0, confidence: 1, source: "mock" },
});

function run(events: CoreEvent[], s: CoreState = initialState()): { s: CoreState; effects: Effect[] } {
  const effects: Effect[] = [];
  for (const ev of events) {
    const t = reduce(s, ev, ctx);
    s = t.state;
    effects.push(...t.effects);
  }
  return { s, effects };
}

const answers: IntentOption[] = ["Unas milanesas, pero sin puré", "Algo liviano", "No tengo hambre", "Lo que haya"].map((text, i) => ({
  id: `a${i}`,
  kind: "SPEAK",
  label: text,
  source: "llm",
  payload: { text },
}));

test("pregunta → opciones → derecha → parpadeo largo → habla", () => {
  const { s: s1, effects: e1 } = run([{ type: "TRANSCRIPT", text: "¿Qué querés comer?", final: true }]);
  assert.equal(s1.phase, "Generating");
  const gen = e1.find((e) => e.type === "GENERATE");
  assert.ok(gen && gen.type === "GENERATE");

  const { s, effects } = run([{ type: "OPTIONS_READY", requestId: gen.requestId, options: answers }, g("LEFT"), g("BLINK_LONG")], s1);
  assert.equal(s.phase, "Speaking");
  const speak = effects.find((e) => e.type === "SPEAK");
  assert.deepEqual(speak, { type: "SPEAK", text: "Unas milanesas, pero sin puré", urgent: false });
  assert.equal(s.turns.at(-1)?.speaker, "user");
});

test("nada se dice sin parpadeo largo", () => {
  const { s: s1, effects: e1 } = run([{ type: "TRANSCRIPT", text: "hola", final: true }]);
  const gen = e1.find((e) => e.type === "GENERATE")!;
  const { s, effects } = run([{ type: "OPTIONS_READY", requestId: (gen as { requestId: number }).requestId, options: answers }, g("RIGHT"), g("LEFT"), g("UP")], s1);
  assert.equal(s.phase, "Selecting");
  assert.equal(effects.some((e) => e.type === "SPEAK"), false);
});

test("↑ otras: primero la segunda página, después pide nuevas sin repetir", () => {
  const { s: s1, effects: e1 } = run([{ type: "TRANSCRIPT", text: "¿comiste?", final: true }]);
  const rid = (e1[0] as { requestId: number }).requestId;
  const { s: s2 } = run([{ type: "OPTIONS_READY", requestId: rid, options: answers }, g("UP")], s1);
  assert.equal(s2.page, 1);
  const { s: s3, effects } = run([g("UP")], s2);
  assert.equal(s3.phase, "Generating");
  const gen = effects.find((e) => e.type === "GENERATE") as { rejected: string[] };
  assert.equal(gen.rejected.length, 4);
});

test("respuestas viejas que llegan tarde se ignoran", () => {
  const { s: s1, effects: e1 } = run([{ type: "TRANSCRIPT", text: "uno", final: true }]);
  const old = (e1[0] as { requestId: number }).requestId;
  const { s: s2 } = run([{ type: "TRANSCRIPT", text: "dos", final: true }], s1);
  const { s } = run([{ type: "OPTIONS_READY", requestId: old, options: answers }], s2);
  assert.equal(s.phase, "Generating");
});

test("↑ desde Escuchando abre ayuda rápida; urgente se dice con voz local", () => {
  const { s, effects } = run([g("UP"), g("LEFT"), g("BLINK_LONG")]);
  assert.equal(s.phase, "Speaking");
  const speak = effects.find((e) => e.type === "SPEAK") as { urgent: boolean; text: string };
  assert.equal(speak.urgent, true);
  const first = QUICK_HELP[0]!;
  assert.equal(speak.text, first.kind === "SPEAK" ? first.payload.text : "");
});

test("clic del cuidador en ayuda rápida confirma al instante desde cualquier fase", () => {
  const { s, effects } = run([{ type: "PICK", optionId: "qh-aire", by: "CLICK" }]);
  assert.equal(s.phase, "Speaking");
  assert.ok(effects.some((e) => e.type === "SPEAK" && e.urgent));
});

test("acción de escritorio: solo se lanza después de confirmar", () => {
  const { s: s1, effects: e1 } = run([g("LEFT")]);
  assert.equal(s1.phase, "Generating");
  const load = e1.find((e) => e.type === "LOAD_ACTIONS") as { requestId: number };
  const action: IntentOption = { id: "x", kind: "DESKTOP_ACTION", label: "Poner música", source: "choice_engine", payload: { actionId: "music", goal: "música" } };
  const { s: s2, effects: e2 } = run([{ type: "OPTIONS_READY", requestId: load.requestId, options: [action] }, g("LEFT")], s1);
  assert.equal(s2.phase, "Confirming");
  assert.equal(e2.some((e) => e.type === "RUN_TASK"), false);
  const { s: s3, effects: e3 } = run([g("BLINK_LONG")], s2);
  assert.equal(s3.phase, "Executing");
  assert.ok(e3.some((e) => e.type === "RUN_TASK"));
});

test("durante la ejecución: cara perdida pausa, parpadeo reanuda, ↑ cancela", () => {
  let s: CoreState = { ...initialState(), phase: "Executing", taskId: "task-1" };
  let t = reduce(s, { type: "TRACKING", event: { type: "TRACKING", status: "FACE_LOST", timestamp: 0 } }, ctx);
  assert.deepEqual(t.effects, [{ type: "PAUSE_TASK", taskId: "task-1" }]);
  s = reduce(t.state, { type: "EXECUTION", event: { taskId: "task-1", status: "PAUSED", progress: 0.5, message: "", timestamp: 0 } }, ctx).state;
  t = reduce(s, g("BLINK_LONG"), ctx);
  assert.deepEqual(t.effects, [{ type: "RESUME_TASK", taskId: "task-1" }]);
  t = reduce(s, g("UP"), ctx);
  assert.deepEqual(t.effects, [{ type: "CANCEL_TASK", taskId: "task-1" }]);
});

test("con el escritorio apagado, ← no rompe: muestra error y vuelve", () => {
  const t = reduce(initialState(), g("LEFT"), { ...ctx, desktopEnabled: false });
  assert.equal(t.state.phase, "Error");
  assert.ok(t.effects.some((e) => e.type === "SCHEDULE_RESET"));
});

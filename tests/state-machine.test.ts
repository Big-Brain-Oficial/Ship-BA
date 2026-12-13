import { test } from "node:test";
import assert from "node:assert/strict";
import type { Gesture, IntentOption } from "../src/contracts/index.ts";
import { HELP_CALL_TEXT, initialState, reduce, type CoreEvent, type CoreState, type Effect, type ReducerContext } from "../src/modules/core/state-machine.ts";
import { FREQUENT, QUICK_HELP } from "../src/modules/communication/phrases.ts";
import { isDemoMode } from "../src/components/demo-mode.ts";
import { parseProgressOverride, ringTarget, sameProgress } from "../src/components/gesture-progress.ts";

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
  const { s, effects } = run([g("UP"), g("LEFT"), g("BLINK_LONG")], { ...initialState(), mode: "conversation" });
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
  const { s: s1, effects: e1 } = run([g("RIGHT")]); // → desde Inicio: Módulo 2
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
  assert.equal(t.state.phase, "Cancelled");
  assert.ok(t.effects.some((e) => e.type === "CANCEL_TASK" && e.taskId === "task-1"));
});

test("con el escritorio apagado, → desde Inicio no rompe: muestra error y vuelve", () => {
  const t = reduce(initialState(), g("RIGHT"), { ...ctx, desktopEnabled: false });
  assert.equal(t.state.phase, "Error");
  assert.ok(t.effects.some((e) => e.type === "SCHEDULE_RESET"));
});

// ---------- D4: desde cada fase se puede cancelar y volver a Escuchando ----------

/** Aplica los efectos de reinicio como lo haría el orquestador (el timer dispara RESET). */
function settle(t: { s: CoreState; effects: Effect[] }): CoreState {
  return t.effects.some((e) => e.type === "SCHEDULE_RESET") ? reduce(t.s, { type: "RESET" }, ctx).state : t.s;
}

const action: IntentOption = { id: "act", kind: "DESKTOP_ACTION", label: "Poner música", source: "choice_engine", payload: { actionId: "music", goal: "música" } };

function inGenerating(): CoreState {
  return run([{ type: "TRANSCRIPT", text: "¿Querés un mate?", final: true }]).s;
}
function inSelecting(): CoreState {
  const s = inGenerating();
  return run([{ type: "OPTIONS_READY", requestId: s.requestId, options: answers }], s).s;
}
function inConfirming(): CoreState {
  return run([g("LEFT")], inSelecting()).s;
}
function inSpeaking(): CoreState {
  return run([g("BLINK_LONG")], inConfirming()).s;
}
function inExecuting(): CoreState {
  const s1 = run([g("RIGHT")]).s; // → desde Inicio: Módulo 2
  return run([{ type: "OPTIONS_READY", requestId: s1.requestId, options: [action] }, g("LEFT"), g("BLINK_LONG")], s1).s;
}

test("cancelar · Escuchando: CANCEL deja todo en Escuchando", () => {
  const { s, effects } = run([{ type: "CANCEL" }]);
  assert.equal(s.phase, "Listening");
  assert.equal(effects.length, 0);
});

test("cancelar · Pensando: ↑ cancela, vuelve a Escuchando y descarta opciones tardías", () => {
  const s0 = inGenerating();
  const t = run([g("UP")], s0);
  assert.equal(t.s.phase, "Cancelled");
  const s = settle(t);
  assert.equal(s.phase, "Listening");
  const late = run([{ type: "OPTIONS_READY", requestId: s0.requestId, options: answers }], s).s;
  assert.equal(late.phase, "Listening");
  assert.equal(late.options.length, 0);
});

test("cancelar · Eligiendo respuestas: ↑ pide otras y ↑ de nuevo cancela", () => {
  const s0 = inSelecting();
  const t = run([g("UP"), g("UP"), g("UP")], s0); // página 2 → otras → cancelar
  assert.equal(t.s.phase, "Cancelled");
  assert.equal(t.effects.some((e) => e.type === "SPEAK"), false);
  assert.equal(settle(t).phase, "Listening");
});

test("cancelar · Eligiendo en un menú: ↑ en la última página vuelve a Escuchando", () => {
  const pages = Math.ceil(FREQUENT.length / ctx.pageSize);
  const t = run([g("LEFT"), g("RIGHT"), ...Array.from({ length: pages }, () => g("UP"))]); // ← Módulo 1, → frases
  assert.equal(t.s.phase, "Listening");
  assert.equal(t.s.menu, null);
});

test("cancelar · Confirmando: ↑ trae otras (no confirma) y se puede salir sin decir nada", () => {
  const t = run([g("UP")], inConfirming());
  assert.equal(t.s.phase, "Selecting");
  assert.equal(t.s.highlighted, null);
  assert.equal(t.s.page, 1); // la segunda página de respuestas
  const out = run([{ type: "CANCEL" }], t.s);
  assert.equal(out.s.phase, "Listening");
  assert.equal(out.effects.some((e) => e.type === "SPEAK"), false);
});

test("cancelar · Hablando: ↑ corta la voz y vuelve a Escuchando", () => {
  const t = run([g("UP")], inSpeaking());
  assert.equal(t.s.phase, "Cancelled");
  assert.ok(t.effects.some((e) => e.type === "CANCEL_SPEECH"));
  assert.equal(settle(t).phase, "Listening");
});

test("cancelar · Haciendo: ↑ cancela en el acto aunque el servidor no conteste", () => {
  const s0 = inExecuting();
  assert.equal(s0.phase, "Executing");
  const t = run([g("UP")], s0);
  assert.equal(t.s.phase, "Cancelled");
  assert.ok(t.effects.some((e) => e.type === "CANCEL_TASK" && e.taskId === s0.taskId));
  // Un SUCCEEDED tardío de esa tarea no la "revive".
  const late = run([{ type: "EXECUTION", event: { taskId: s0.taskId!, status: "SUCCEEDED", progress: 1, message: "", timestamp: 0 } }], t.s);
  assert.equal(late.s.phase, "Cancelled");
  assert.equal(settle(t).phase, "Listening");
});

test("cancelar · Haciendo en pausa (cara perdida): ↑ también cancela", () => {
  const s0 = inExecuting();
  const paused = run([
    { type: "TRACKING", event: { type: "TRACKING", status: "FACE_LOST", timestamp: 0 } },
    { type: "EXECUTION", event: { taskId: s0.taskId!, status: "PAUSED", progress: 0.3, message: "", timestamp: 0 } },
  ], s0).s;
  const t = run([g("UP")], paused);
  assert.equal(t.s.phase, "Cancelled");
  assert.ok(t.effects.some((e) => e.type === "CANCEL_TASK"));
});

test("cancelar · Haciendo: si la tarea falla al arrancar, pasa a Error y vuelve", () => {
  const s0 = inExecuting();
  const t = run([{ type: "EXECUTION", event: { taskId: s0.taskId!, status: "FAILED", progress: 0, message: "No pude", timestamp: 0 } }], s0);
  assert.equal(t.s.phase, "Error");
  assert.equal(settle(t).phase, "Listening");
});

for (const [name, s0] of [
  ["Listo", { ...initialState(), phase: "Completed" }],
  ["Cancelado", { ...initialState(), phase: "Cancelled" }],
  ["Algo falló", { ...initialState(), phase: "Error", error: "x" }],
] as const) {
  test(`cancelar · ${name}: cualquier gesto o RESET vuelve a Escuchando`, () => {
    for (const gesture of ["UP", "LEFT", "RIGHT", "BLINK_LONG"] as const) {
      assert.equal(reduce(s0, g(gesture), ctx).state.phase, "Listening");
    }
    assert.equal(reduce(s0, { type: "RESET" }, ctx).state.phase, "Listening");
  });
}

test("cancelar · CANCEL (clic o teclado) desde cualquier fase termina en Escuchando", () => {
  const phases: [string, CoreState][] = [
    ["Listening", initialState()],
    ["Generating", inGenerating()],
    ["Selecting", inSelecting()],
    ["Confirming", inConfirming()],
    ["Speaking", inSpeaking()],
    ["Executing", inExecuting()],
  ];
  for (const [name, s0] of phases) {
    assert.equal(s0.phase, name);
    const s = settle(run([{ type: "CANCEL" }], s0));
    assert.equal(s.phase, "Listening", `desde ${name}`);
  }
});

// ---------- Pausa de la escucha ----------

test("parpadeo largo en Escuchando pausa/reanuda la escucha y no cambia de fase", () => {
  const t = reduce(initialState(), g("BLINK_LONG"), ctx);
  assert.equal(t.state.phase, "Listening");
  assert.deepEqual(t.effects, [{ type: "TOGGLE_LISTENING" }]);
});

test("el parpadeo largo solo pausa la escucha en Escuchando", () => {
  for (const [name, s0] of [
    ["Generating", inGenerating()],
    ["Selecting", inSelecting()],
    ["Confirming", inConfirming()],
    ["Speaking", inSpeaking()],
    ["Executing", inExecuting()],
    ["Completed", { ...initialState(), phase: "Completed" } as CoreState],
  ] as const) {
    const t = reduce(s0, g("BLINK_LONG"), ctx);
    assert.equal(t.effects.some((e) => e.type === "TOGGLE_LISTENING"), false, `desde ${name}`);
  }
});

// ---------- Inicio y módulos ----------

const music: IntentOption = { id: "m", kind: "DESKTOP_ACTION", label: "Poner música", source: "choice_engine", payload: { actionId: "music", goal: "música" } };
const actionsPage = (n: number): IntentOption[] => Array.from({ length: n }, (_, i) => ({ ...music, id: `m${i}`, label: `Acción ${i}` }));
const module1 = (): CoreState => ({ ...initialState(), mode: "conversation" });
/** Módulo 2 con el menú de acciones cargado. */
function inModule2(options: IntentOption[] = [music]): CoreState {
  const s1 = run([g("RIGHT")]).s;
  return run([{ type: "OPTIONS_READY", requestId: s1.requestId, options }], s1).s;
}

test("inicio: la app arranca en la pantalla de inicio, escuchando", () => {
  const s = initialState();
  assert.equal(s.phase, "Listening");
  assert.equal(s.mode, "home");
});

test("inicio: ← entra a conversar (Módulo 1) sin pedir nada", () => {
  const { s, effects } = run([g("LEFT")]);
  assert.equal(s.phase, "Listening");
  assert.equal(s.mode, "conversation");
  assert.deepEqual(effects, []);
});

test("inicio: → entra a usar la compu (Módulo 2) directo al menú de acciones", () => {
  const { s, effects } = run([g("RIGHT")]);
  assert.equal(s.mode, "computer");
  assert.equal(s.phase, "Generating");
  assert.equal(s.menu, "actions");
  assert.ok(effects.some((e) => e.type === "LOAD_ACTIONS"));
  const ready = inModule2();
  assert.equal(ready.phase, "Selecting");
  assert.equal(ready.menu, "actions");
});

test("inicio: ↑ abre la ayuda urgente y, al terminar, vuelve al inicio", () => {
  const { s } = run([g("UP")]);
  assert.equal(s.menu, "quick_help");
  assert.equal(s.mode, "home");
  const t = run([g("LEFT"), g("BLINK_LONG"), { type: "SPEECH_DONE" }, { type: "RESET" }], s);
  assert.ok(t.effects.some((e) => e.type === "SPEAK" && e.urgent));
  assert.equal(t.s.phase, "Listening");
  assert.equal(t.s.mode, "home");
});

test("inicio: una pregunta oída pasa a conversar y genera respuestas", () => {
  const { s, effects } = run([{ type: "TRANSCRIPT", text: "¿Cómo estás?", final: true }]);
  assert.equal(s.mode, "conversation");
  assert.equal(s.phase, "Generating");
  assert.ok(effects.some((e) => e.type === "GENERATE"));
});

test("Módulo 1: ← vuelve al inicio (ya no abre acciones)", () => {
  const { s, effects } = run([g("LEFT")], module1());
  assert.equal(s.phase, "Listening");
  assert.equal(s.mode, "home");
  assert.equal(effects.some((e) => e.type === "LOAD_ACTIONS"), false);
});

test("Módulo 1: → frases rápidas y ↑ ayuda urgente", () => {
  assert.equal(run([g("RIGHT")], module1()).s.menu, "frequent");
  assert.equal(run([g("UP")], module1()).s.menu, "quick_help");
});

test("Módulo 1: la pregunta oída sigue generando respuestas y al terminar vuelve a Módulo 1", () => {
  const { s: s1, effects } = run([{ type: "TRANSCRIPT", text: "¿Querés un mate?", final: true }], module1());
  assert.equal(s1.phase, "Generating");
  const gen = effects.find((e) => e.type === "GENERATE") as { requestId: number };
  const done = run([{ type: "OPTIONS_READY", requestId: gen.requestId, options: answers }, g("LEFT"), g("BLINK_LONG"), { type: "SPEECH_DONE" }, { type: "RESET" }], s1).s;
  assert.equal(done.phase, "Listening");
  assert.equal(done.mode, "conversation");
});

test("Módulo 1: el parpadeo largo sigue pausando la escucha (también en inicio)", () => {
  assert.deepEqual(reduce(module1(), g("BLINK_LONG"), ctx).effects, [{ type: "TOGGLE_LISTENING" }]);
  assert.deepEqual(reduce(initialState(), g("BLINK_LONG"), ctx).effects, [{ type: "TOGGLE_LISTENING" }]);
});

test("Módulo 2: ↑ sin más páginas vuelve al inicio; con más páginas, primero pasa de página", () => {
  const one = run([g("UP")], inModule2());
  assert.equal(one.s.phase, "Listening");
  assert.equal(one.s.mode, "home");
  const two = run([g("UP")], inModule2(actionsPage(3)));
  assert.equal(two.s.phase, "Selecting");
  assert.equal(two.s.page, 1);
  const out = run([g("UP")], two.s);
  assert.equal(out.s.mode, "home");
});

test("Módulo 2: lo que se oye no saca de las acciones ni genera respuestas", () => {
  const { s, effects } = run([{ type: "TRANSCRIPT", text: "¿Qué hora es?", final: true }], inModule2());
  assert.equal(s.phase, "Selecting");
  assert.equal(s.menu, "actions");
  assert.equal(effects.length, 0);
});

test("Módulo 2: después de hacer la tarea vuelve al inicio", () => {
  const s0 = run([g("LEFT"), g("BLINK_LONG")], inModule2()).s;
  assert.equal(s0.phase, "Executing");
  const done = run([{ type: "EXECUTION", event: { taskId: s0.taskId!, status: "SUCCEEDED", progress: 1, message: "", timestamp: 0 } }, { type: "RESET" }], s0).s;
  assert.equal(done.phase, "Listening");
  assert.equal(done.mode, "home");
});

test("Módulo 2: con el escritorio apagado muestra error y vuelve al inicio", () => {
  const t = reduce(initialState(), g("RIGHT"), { ...ctx, desktopEnabled: false });
  assert.equal(t.state.phase, "Error");
  assert.equal(reduce(t.state, { type: "RESET" }, ctx).state.mode, "home");
});

test("clic en los módulos: GO lleva a cada uno y de vuelta al inicio", () => {
  assert.equal(run([{ type: "GO", mode: "conversation" }]).s.mode, "conversation");
  const pc = run([{ type: "GO", mode: "computer" }]);
  assert.equal(pc.s.menu, "actions");
  assert.ok(pc.effects.some((e) => e.type === "LOAD_ACTIONS"));
  const back = run([{ type: "GO", mode: "home" }], module1()).s;
  assert.equal(back.mode, "home");
  assert.equal(back.phase, "Listening");
});

test("ayuda urgente por clic: siempre se abre; corta la voz o la tarea en curso", () => {
  const fromSpeaking = run([{ type: "OPEN_MENU", menu: "quick_help" }], inSpeaking());
  assert.equal(fromSpeaking.s.menu, "quick_help");
  assert.equal(fromSpeaking.s.phase, "Selecting");
  assert.ok(fromSpeaking.effects.some((e) => e.type === "CANCEL_SPEECH"));
  const s0 = inExecuting();
  const fromExec = run([{ type: "OPEN_MENU", menu: "quick_help" }], s0);
  assert.equal(fromExec.s.menu, "quick_help");
  assert.equal(fromExec.s.taskId, null);
  assert.ok(fromExec.effects.some((e) => e.type === "CANCEL_TASK" && e.taskId === s0.taskId));
});

test("ayuda urgente por mirada: ↑ desde Escuchando en inicio y en Módulo 1, nunca inaccesible", () => {
  for (const s0 of [initialState(), module1()]) assert.equal(reduce(s0, g("UP"), ctx).state.menu, "quick_help");
  // Desde cualquier otra fase, ↑ repetido siempre termina en Escuchando, donde ↑ abre la ayuda.
  for (const s0 of [inGenerating(), inSelecting(), inConfirming(), inSpeaking(), inExecuting(), inModule2(actionsPage(5))]) {
    let s = s0;
    for (let i = 0; i < 8 && s.phase !== "Listening"; i++) s = settle(run([g("UP")], s));
    assert.equal(s.phase, "Listening");
    assert.equal(reduce(s, g("UP"), ctx).state.menu, "quick_help");
  }
});

// ---------- fix/arriba ----------

test("fix ↑ · Inicio: ↑ abre Ayuda urgente y dice la frase de ayuda en voz alta, sin red", () => {
  const { s, effects } = run([g("UP")]);
  assert.equal(s.phase, "Selecting");
  assert.equal(s.menu, "quick_help");
  assert.deepEqual(effects[0], { type: "SPEAK", text: HELP_CALL_TEXT, urgent: true });
  // Sin red: nada que dependa del servidor o del LLM.
  assert.equal(effects.some((e) => e.type === "GENERATE" || e.type === "LOAD_ACTIONS"), false);
  // Y se puede precisar enseguida: elegir una frase y decirla.
  const t = run([g("LEFT"), g("BLINK_LONG")], s);
  assert.equal(t.s.phase, "Speaking");
  assert.ok(t.effects.some((e) => e.type === "SPEAK" && e.urgent));
});

test("fix ↑ · Eligiendo con una tarjeta mirada: ↑ trae OTRAS respuestas nuevas, sin repetir", () => {
  // Una sola página (2 respuestas): ↑ pide una tanda nueva aunque haya una tarjeta resaltada.
  const s1 = inGenerating();
  const two = answers.slice(0, 2);
  const confirming = run([{ type: "OPTIONS_READY", requestId: s1.requestId, options: two }, g("LEFT")], s1).s;
  assert.equal(confirming.phase, "Confirming");
  const t = run([g("UP")], confirming);
  assert.equal(t.s.phase, "Generating");
  const gen = t.effects.find((e) => e.type === "GENERATE") as { rejected: string[] };
  assert.deepEqual(gen.rejected, two.map((o) => o.label));
  assert.equal(t.effects.some((e) => e.type === "SPEAK"), false);
});

test("fix ↑ · Eligiendo: si ya no hay más respuestas, ↑ vuelve a Escuchando (Módulo 1)", () => {
  const s1 = run([g("UP")], inSelecting()).s; // página 2
  const t = run([g("UP")], s1); // pide otras
  assert.equal(t.s.phase, "Generating");
  const empty = run([{ type: "OPTIONS_READY", requestId: t.s.requestId, options: [] }], t.s).s;
  assert.equal(empty.phase, "Listening");
  assert.equal(empty.mode, "conversation");
  // En un menú fijo, ↑ en la última página (aun con una tarjeta mirada) también vuelve a Escuchando.
  const pages = Math.ceil(FREQUENT.length / ctx.pageSize);
  const last = run([g("LEFT"), g("RIGHT"), ...Array.from({ length: pages - 1 }, () => g("UP")), g("LEFT")]).s;
  assert.equal(last.phase, "Confirming");
  const out = run([g("UP")], last).s;
  assert.equal(out.phase, "Listening");
  assert.equal(out.mode, "conversation");
});

test("fix ↑ · conversación fluida: 3 preguntas seguidas, cada una vuelve sola a Escuchando", () => {
  let s: CoreState = { ...initialState(), mode: "conversation" };
  for (const q of ["¿Cómo estás?", "¿Querés un mate?", "¿Ponemos música?"]) {
    const asked = run([{ type: "TRANSCRIPT", text: q, final: true }], s);
    const gen = asked.effects.find((e) => e.type === "GENERATE") as { requestId: number };
    const spoke = run([{ type: "OPTIONS_READY", requestId: gen.requestId, options: answers }, g("LEFT"), g("BLINK_LONG"), { type: "SPEECH_DONE" }], asked.s);
    assert.equal(spoke.s.phase, "Completed");
    assert.ok(spoke.effects.some((e) => e.type === "SCHEDULE_RESET"), "vuelve sola, sin otro gesto");
    s = run([{ type: "RESET" }], spoke.s).s;
    assert.equal(s.phase, "Listening");
    assert.equal(s.mode, "conversation");
  }
  assert.equal(s.turns.length, 6);
});

// ---------- Solo diálogo (VITE_SOLO_DIALOGO) ----------

const solo: ReducerContext = { ...ctx, soloDialog: true };
const runSolo = (events: CoreEvent[], s: CoreState = initialState("conversation")) => {
  const effects: Effect[] = [];
  for (const ev of events) {
    const t = reduce(s, ev, solo);
    s = t.state;
    effects.push(...t.effects);
  }
  return { s, effects };
};
function soloSelecting(): CoreState {
  const a = runSolo([{ type: "TRANSCRIPT", text: "¿Qué querés comer?", final: true }]);
  return runSolo([{ type: "OPTIONS_READY", requestId: a.s.requestId, options: answers }], a.s).s;
}

test("solo diálogo · la app abre directo en Escuchando, sin Inicio", async () => {
  const { Orchestrator } = await import("../src/modules/core/orchestrator.ts");
  const o = new Orchestrator({ soloDialog: true } as unknown as ConstructorParameters<typeof Orchestrator>[0]);
  assert.equal(o.state.phase, "Listening");
  assert.equal(o.state.mode, "conversation");
  // ← / → en Escuchando no llevan a ningún lado (ni Inicio ni Módulo 2).
  for (const gesture of ["LEFT", "RIGHT"] as const) {
    const t = runSolo([g(gesture)]);
    assert.equal(t.s.phase, "Listening");
    assert.deepEqual(t.effects, []);
  }
});

test("solo diálogo · Escuchando: ↑ dice la ayuda urgente en voz alta, sin red", () => {
  const t = runSolo([g("UP")]);
  assert.equal(t.s.phase, "Speaking");
  assert.deepEqual(t.effects, [{ type: "SPEAK", text: HELP_CALL_TEXT, urgent: true }]);
});

test("solo diálogo · Eligiendo sin marcar: ↑ SIEMPRE pide 2 nuevas al LLM, sin repetir, cambiando de rumbo; si falla, locales no mostradas", async () => {
  const { steerFor } = await import("../src/modules/communication/server/prompt.ts");
  const local: IntentOption[] = ["Sí", "No", "Dame un momento"].map((t, i) => ({ id: `l${i}`, kind: "SPEAK", label: t, source: "fallback", payload: { text: t } }));
  const soloL: ReducerContext = { ...solo, localAnswers: local };
  const step = (s: CoreState, ev: CoreEvent) => reduce(s, ev, soloL);
  const s0 = soloSelecting(); // 4 respuestas, se ven las 2 primeras
  assert.equal(step(s0, g("LEFT")).state.highlighted, 0); // ← / → siguen marcando

  // 1ª vez: pide nuevas con las 2 mostradas; mientras, "Buscando otras…" (Generating con rejected).
  let t = step(s0, g("UP"));
  assert.equal(t.state.phase, "Generating");
  let gen = t.effects.find((e) => e.type === "GENERATE") as { rejected: string[]; requestId: number };
  assert.deepEqual(gen.rejected, answers.slice(0, 2).map((o) => o.label));
  // El LLM repite una ya mostrada: se descarta y quedan 2 nuevas, reemplazando las tarjetas.
  const reply = [answers[0]!, answers[2]!, answers[3]!];
  let s = step(t.state, { type: "OPTIONS_READY", requestId: gen.requestId, options: reply }).state;
  assert.equal(s.phase, "Selecting");
  assert.deepEqual(s.options.map((o) => o.label), [answers[2]!.label, answers[3]!.label]);

  // 2ª vez: el LLM falla o tarda (> 4 s): frases locales que no se mostraron.
  t = step(s, g("UP"));
  gen = t.effects.find((e) => e.type === "GENERATE") as { rejected: string[]; requestId: number };
  assert.equal(gen.rejected.length, 4); // todas las ya mostradas para esta pregunta
  s = step(t.state, { type: "OPTIONS_FAILED", requestId: gen.requestId, message: "timeout" }).state;
  assert.equal(s.phase, "Selecting");
  assert.deepEqual(s.options.map((o) => o.label), ["Sí", "No"]);

  // El pedido cambia de rumbo cada vez más: tono → postura → preguntar / cambiar de tema / momento.
  assert.match(steerFor(2), /TONO/);
  assert.match(steerFor(4), /POSTURA/);
  assert.match(steerFor(6), /RUMBO/);
  assert.match(steerFor(12), /RUMBO/);
});

test("solo diálogo · con una marcada: ← / → cambian, parpadeo largo la dice, ↑ desmarca", () => {
  const marked = runSolo([g("LEFT")], soloSelecting()).s;
  assert.equal(marked.phase, "Confirming");
  assert.equal(runSolo([g("RIGHT")], marked).s.highlighted, 1);
  const up = runSolo([g("UP")], marked).s;
  assert.equal(up.phase, "Selecting");
  assert.equal(up.highlighted, null);
  assert.equal(up.page, 0);
  const said = runSolo([g("BLINK_LONG")], marked);
  assert.equal(said.s.phase, "Speaking");
  assert.ok(said.effects.some((e) => e.type === "SPEAK" && e.text === "Unas milanesas, pero sin puré"));
});

test("solo diálogo · después de hablar vuelve solo a Escuchando; el parpadeo en Escuchando alterna la escucha", () => {
  const said = runSolo([g("LEFT"), g("BLINK_LONG"), { type: "SPEECH_DONE" }], soloSelecting());
  assert.ok(said.effects.some((e) => e.type === "SCHEDULE_RESET"));
  const back = runSolo([{ type: "RESET" }], said.s).s;
  assert.equal(back.phase, "Listening");
  assert.equal(back.mode, "conversation");
  assert.deepEqual(runSolo([g("BLINK_LONG")], back).effects, [{ type: "TOGGLE_LISTENING" }]);
  // Y la ayuda dicha con ↑ también vuelve sola.
  const help = runSolo([g("UP"), { type: "SPEECH_DONE" }]);
  assert.ok(help.effects.some((e) => e.type === "SCHEDULE_RESET"));
});

test("solo diálogo · línea de gestos: dice lo que se puede hacer en cada pantalla", async () => {
  const { gestureHint } = await import("../src/components/gesture-hints.ts");
  assert.equal(gestureHint("Listening", { blinkPause: false }), "↑ ayuda urgente");
  assert.equal(gestureHint("Selecting", { blinkPause: false }), "← → elegir · ↑ otras");
  assert.equal(gestureHint("Confirming", { blinkPause: false }), "← → cambiar · parpadeo largo: decir · ↑ atrás");
  assert.equal(gestureHint("Speaking", { blinkPause: false }), "↑ callar");
});

// ---------- D3: modo demo ----------

test("modo demo: se activa con ?demo y se apaga con ?demo=0", () => {
  assert.equal(isDemoMode(""), false);
  assert.equal(isDemoMode("?demo"), true);
  assert.equal(isDemoMode("?x=1&demo=1"), true);
  assert.equal(isDemoMode("?demo=false"), false);
  assert.equal(isDemoMode("?demo=0"), false);
});

// ---------- Anillo del gesto ----------
test("anillo: ←/→ sobre su tarjeta, ↑ sobre 'otras', parpadeo sobre la resaltada solo al confirmar", () => {
  assert.equal(ringTarget({ gesture: "LEFT", value: 0.5 }, "Selecting", null), "left");
  assert.equal(ringTarget({ gesture: "RIGHT", value: 0.5 }, "Confirming", "left"), "right");
  assert.equal(ringTarget({ gesture: "UP", value: 0.5 }, "Listening", null), "up");
  assert.equal(ringTarget({ gesture: "BLINK_LONG", value: 0.5 }, "Confirming", "right"), "right");
  assert.equal(ringTarget({ gesture: "BLINK_LONG", value: 0.5 }, "Selecting", null), null);
  assert.equal(ringTarget({ gesture: "LEFT", value: 0 }, "Selecting", null), null);
  assert.equal(ringTarget({ gesture: "LEFT", value: 0.5 }, "Speaking", null), null);
});

test("anillo: ?progress=LEFT:0.6 sirve para probar sin cámara; no re-renderiza por cambios mínimos", () => {
  assert.deepEqual(parseProgressOverride("?demo&progress=blink_long:0.8"), { gesture: "BLINK_LONG", value: 0.8 });
  assert.equal(parseProgressOverride("?progress=NADA:1"), null);
  assert.equal(parseProgressOverride(""), null);
  assert.equal(sameProgress({ gesture: "UP", value: 0.5 }, { gesture: "UP", value: 0.51 }), true);
  assert.equal(sameProgress({ gesture: "UP", value: 0.5 }, { gesture: "LEFT", value: 0.5 }), false);
});

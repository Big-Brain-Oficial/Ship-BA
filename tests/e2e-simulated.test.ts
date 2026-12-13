// Flujo completo con el orquestador real y mocks que respetan los contratos.
// Es la prueba de integración que tiene que seguir pasando a medida que cada integrante reemplaza su mock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Orchestrator } from "../src/modules/core/orchestrator.ts";
import { HELP_CALL_TEXT } from "../src/modules/core/state-machine.ts";
import { FREQUENT, QUICK_HELP } from "../src/modules/communication/phrases.ts";
import { DEMO_PROFILE } from "../src/config/profile.ts";
import { MockIntentGenerator, RecordingSpeechSynthesizer, ScriptedGestureSource, ScriptedTranscriber } from "../src/mocks/index.ts";
import { TaskExecutor } from "../src/modules/desktop-execution/executor/executor.ts";
import { DESKTOP_CATALOG } from "../src/modules/desktop-execution/catalog.ts";
import { MockDecisionProvider } from "../src/modules/desktop-execution/providers/mock-provider.ts";
import { DryRunDesktopAdapter } from "../src/modules/desktop-execution/adapters/desktop-adapter.ts";
import { InMemoryHistoryStore } from "../src/modules/desktop-execution/executor/history-store.ts";
import { InProcessDesktopClient, waitFor } from "./helpers.ts";

function build() {
  const gestures = new ScriptedGestureSource();
  const transcriber = new ScriptedTranscriber();
  const tts = new RecordingSpeechSynthesizer();
  const history = new InMemoryHistoryStore();
  const adapter = new DryRunDesktopAdapter("darwin");
  const executor = new TaskExecutor({
    catalog: DESKTOP_CATALOG,
    provider: new MockDecisionProvider(),
    adapter,
    history,
    enabled: true,
    minConfidence: 0.7,
    stepDelayMs: 20,
    countdownStepMs: 5,
  });
  const orch = new Orchestrator({
    gestures,
    transcriber,
    generator: new MockIntentGenerator(),
    tts,
    desktop: new InProcessDesktopClient(executor, history),
    profile: DEMO_PROFILE,
    quickHelp: QUICK_HELP,
    frequent: FREQUENT,
    resetAfterMs: 30,
  });
  return { orch, gestures, transcriber, tts, adapter, history };
}

test("Módulo 1: el jurado pregunta, dos miradas, la notebook responde", async () => {
  const { orch, gestures, transcriber, tts } = build();
  await orch.start();
  transcriber.say("¿Qué querés comer hoy?");
  await waitFor(() => orch.state.phase === "Selecting");
  gestures.gesture("LEFT");
  gestures.gesture("BLINK_LONG");
  await waitFor(() => tts.spoken.length === 1);
  assert.equal(tts.spoken[0]?.text, "Unas milanesas, pero sin puré");
  await waitFor(() => orch.state.phase === "Listening");
  assert.ok(orch.metrics.lastSuggestMs !== null);
  orch.stop();
});

test("Módulo 2: → desde Inicio, elegir, confirmar, se ejecuta y queda en el historial", async () => {
  const { orch, gestures, adapter, history } = build();
  await orch.start();
  gestures.gesture("RIGHT");
  await waitFor(() => orch.state.phase === "Selecting" && orch.state.menu === "actions");
  gestures.gesture("RIGHT");
  gestures.gesture("BLINK_LONG");
  await waitFor(() => orch.state.phase === "Completed" || orch.state.phase === "Listening");
  assert.equal(adapter.opened.length, 1);
  assert.equal(history.entries.length, 1);
  orch.stop();
});

test("Módulo 2: si se pierde la cara se pausa, y ↑ cancela", async () => {
  const { orch, gestures, adapter } = build();
  await orch.start();
  gestures.gesture("RIGHT"); // → desde Inicio: Módulo 2
  await waitFor(() => orch.state.phase === "Selecting");
  gestures.gesture("LEFT");
  gestures.gesture("BLINK_LONG");
  gestures.face(false);
  await waitFor(() => orch.state.execution?.status === "PAUSED");
  gestures.gesture("UP");
  await waitFor(() => orch.state.phase === "Cancelled" || orch.state.execution?.status === "CANCELLED");
  assert.equal(adapter.opened.length, 0);
  orch.stop();
});

test("calibrando: los gestos se descartan y después vuelven a andar", async () => {
  const { orch, gestures, tts } = build();
  await orch.start();
  orch.ignoreGestures = true;
  gestures.gesture("UP");
  gestures.gesture("BLINK_LONG");
  assert.equal(orch.state.phase, "Listening");
  gestures.face(false); // la pérdida de cara sí se sigue registrando
  assert.equal(orch.state.faceLost, true);
  gestures.face(true);
  orch.ignoreGestures = false;
  assert.equal(tts.spoken.length, 0); // nada de lo descartado se dijo
  gestures.gesture("UP");
  assert.equal(orch.state.phase, "Selecting");
  assert.deepEqual(tts.spoken.map((x) => x.text), [HELP_CALL_TEXT]); // ↑ en Inicio pide ayuda en voz alta
  orch.stop();
});

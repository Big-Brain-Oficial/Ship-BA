// Micrófono, voz y máquina de estados juntos: la app no se escucha a sí misma y el micrófono vuelve solo.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { EyeTrackingEvent, Gesture, GestureSource, IntentOption } from "../src/contracts/index.ts";
import { DEMO_PROFILE } from "../src/config/profile.ts";
import { FREQUENT, QUICK_HELP, WebSpeechTranscriber } from "../src/modules/communication/index.ts";
import { SpeechGate } from "../src/modules/communication/speech-gate.ts";
import { BrowserSpeechSynthesizer } from "../src/modules/communication/synthesizers.ts";
import type { RecognitionLike, RecognitionResultEvent } from "../src/modules/communication/transcribers.ts";
import { Orchestrator } from "../src/modules/core/orchestrator.ts";
import { withListeningAction } from "../src/modules/core/listening-action.ts";
import { blinkToggles } from "../src/modules/core/runtime.ts";
import { config } from "../src/config/index.ts";
import { waitFor } from "./helpers.ts";

/** Voz del navegador simulada: habla hasta que se la termina o se la cancela. */
function fakeVoice(t: TestContext) {
  let current: { text: string; onend?: () => void } | null = null;
  const said: string[] = [];
  const stop = () => {
    const u = current;
    current = null;
    u?.onend?.();
  };
  const g = globalThis as Record<string, unknown>;
  const before = [g.speechSynthesis, g.SpeechSynthesisUtterance];
  g.speechSynthesis = { getVoices: () => [], cancel: stop, speak: (u: { text: string }) => { current = u; said.push(u.text); } };
  g.SpeechSynthesisUtterance = class { onend?: () => void; constructor(public text: string) {} };
  t.after(() => { [g.speechSynthesis, g.SpeechSynthesisUtterance] = before; });
  return { said, finish: stop };
}

async function setup(t: TestContext, blinkPause = false) {
  const ran: string[] = [];
  const music: IntentOption = { id: "m", kind: "DESKTOP_ACTION", label: "Poner música", payload: { actionId: "music", goal: "x" }, source: "choice_engine" };
  const off = async () => {};
  const inner = { listOptions: async () => [music, { ...music, id: "n", label: "Noticias" }], run: async (k: { actionId: string }) => void ran.push(k.actionId), pause: off, resume: off, cancel: off };
  const voice = fakeVoice(t);
  let clock = 10_000;
  const gate = new SpeechGate(undefined, () => clock);
  const rec = { start() {}, stop() {}, abort() {}, onresult: null } as unknown as RecognitionLike;
  const mic = new WebSpeechTranscriber({ gate, muteKey: false, createRecognition: () => rec });
  let emit: (e: EyeTrackingEvent) => void = () => {};
  const gestures: GestureSource = { kind: "mock", start: async () => {}, stop: () => {}, subscribe: (l) => ((emit = l), () => {}) };
  const answer = (text: string): IntentOption => ({ id: text, kind: "SPEAK", label: text, payload: { text }, source: "llm" });
  const asked: string[] = [];
  const orch = new Orchestrator({
    gestures, transcriber: mic, tts: new BrowserSpeechSynthesizer(gate), desktop: withListeningAction(inner, gate), profile: DEMO_PROFILE,
    generator: { generate: async (c) => (asked.push(c.transcript), [answer("Unas milanesas con puré"), answer("Algo liviano")]) },
    quickHelp: QUICK_HELP, frequent: FREQUENT, resetAfterMs: 5,
    toggleListening: () => { if (blinkToggles(gate.isMuted(), blinkPause)) gate.toggleMuted(); },
  });
  await orch.start();
  t.after(() => orch.stop());
  return {
    voice, gate, orch, asked, ran,
    hear(text: string) {
      rec.onresult?.({ resultIndex: 0, results: { length: 1, 0: { isFinal: true, 0: { transcript: text } } } } as unknown as RecognitionResultEvent);
    },
    gesture: (gesture: Gesture) => emit({ type: "GESTURE", gesture, timestamp: 0, confidence: 1, source: "mock" }),
    wait: (ms: number) => void (clock += ms),
    phase: (p: string) => waitFor(() => orch.state.phase === p),
  };
}

async function speaking(s: Awaited<ReturnType<typeof setup>>) {
  s.hear("¿Qué querés comer?");
  await s.phase("Selecting");
  s.gesture("LEFT");
  s.gesture("BLINK_LONG");
  await s.phase("Speaking");
  assert.deepEqual(s.voice.said, ["Unas milanesas con puré"]);
}

test("micrófono: mientras habla no se transcribe, y al terminar vuelve a escuchar solo", async (t) => {
  const s = await setup(t);
  await speaking(s);
  s.hear("unas milanesas con puré");
  s.voice.finish();
  await s.phase("Listening");
  s.hear("milanesas con puré"); // cola del eco
  s.wait(700);
  s.hear("unas milanesas con puré"); // eco que Chrome entrega tarde
  assert.deepEqual(s.asked, ["¿Qué querés comer?"]);
  s.hear("¿Querés un mate?");
  await s.phase("Selecting");
  assert.deepEqual(s.asked, ["¿Qué querés comer?", "¿Querés un mate?"]);
});

test("micrófono: si se cancela con ↑ mientras habla, también vuelve", async (t) => {
  const s = await setup(t);
  await speaking(s);
  s.gesture("UP");
  await s.phase("Listening");
  assert.equal(s.gate.isSpeaking(), false);
  s.wait(700);
  s.hear("¿Querés un mate?");
  await s.phase("Selecting");
  assert.equal(s.asked.at(-1), "¿Querés un mate?");
});

test("micrófono: la ayuda rápida urgente se dice y después se vuelve a escuchar", async (t) => {
  const s = await setup(t);
  s.gesture("LEFT"); // Módulo 1: ↑ abre la ayuda sin decir nada hasta elegir
  s.gesture("UP");
  await s.phase("Selecting");
  s.gesture("LEFT");
  s.gesture("BLINK_LONG");
  await s.phase("Speaking");
  assert.equal(s.voice.said.length, 1);
  s.hear("me duele algo vení por favor");
  s.voice.finish();
  await s.phase("Listening");
  assert.deepEqual(s.asked, []);
  s.wait(700);
  s.hear("¿Dónde te duele?");
  await s.phase("Selecting");
  assert.deepEqual(s.asked, ["¿Dónde te duele?"]);
});

test("pausa con parpadeo apagada (demo): confirmar o parpadear de más nunca apaga el micrófono", async (t) => {
  assert.equal(config.blinkPause, false);
  const s = await setup(t);
  await speaking(s); // confirma con parpadeo largo
  s.gesture("BLINK_LONG"); // otro, mientras habla
  s.voice.finish();
  await s.phase("Listening");
  s.gesture("BLINK_LONG"); // y otro, ya en Escuchando
  assert.equal(s.gate.isMuted(), false);
  s.wait(700);
  s.hear("¿Querés un mate?");
  await s.phase("Selecting");
});

test("pausa con parpadeo apagada: si alguien pausó con la tecla M, el parpadeo largo reanuda", async (t) => {
  const s = await setup(t);
  s.gate.setMuted(true);
  s.hear("¿Qué querés comer?");
  assert.deepEqual(s.asked, []);
  s.gesture("BLINK_LONG");
  assert.equal(s.gate.isMuted(), false);
});

test("pausa con parpadeo habilitada: solo en Escuchando, y en pausa la ayuda urgente anda igual", async (t) => {
  const s = await setup(t, true);
  await speaking(s); // el parpadeo que confirma no pausa
  assert.equal(s.gate.isMuted(), false);
  s.voice.finish();
  await s.phase("Listening");
  s.gesture("BLINK_LONG");
  assert.equal(s.gate.isMuted(), true);
  s.gesture("UP");
  await s.phase("Selecting");
  s.gesture("LEFT");
  s.gesture("BLINK_LONG");
  await s.phase("Speaking");
  assert.equal(s.voice.said.length, 2);
  assert.equal(s.gate.isMuted(), true);
});

test("la persona apaga y prende la escucha sola, con la mirada y confirmando", async (t) => {
  const s = await setup(t);
  const toggle = async (label: string) => {
    s.gesture("RIGHT"); // Usar mi compu
    await s.phase("Selecting");
    assert.deepEqual(s.orch.state.options.map((o) => o.label), ["Poner música", label, "Noticias"]);
    const before = s.gate.isMuted();
    s.gesture("RIGHT");
    assert.equal(s.gate.isMuted(), before, "mirarla no alcanza");
    s.gesture("BLINK_LONG");
    await s.phase("Listening");
    assert.equal(s.gate.isMuted(), !before);
    assert.equal(s.orch.state.mode, "home");
  };

  await toggle("Dejar de escuchar");
  s.hear("¿Qué querés comer?");
  assert.deepEqual(s.asked, [], "apagada, nada de lo que se oye entra");

  await toggle("Volver a escuchar");
  s.hear("¿Qué querés comer?");
  await s.phase("Selecting");
  assert.deepEqual(s.ran, [], "no pasa por el servidor");
});

test("escucha apagada con la mirada: un parpadeo largo en el inicio la vuelve a prender", async (t) => {
  const s = await setup(t);
  s.gesture("RIGHT");
  await s.phase("Selecting");
  s.gesture("RIGHT");
  s.gesture("BLINK_LONG");
  await s.phase("Listening");
  assert.equal(s.gate.isMuted(), true);
  s.gesture("BLINK_LONG");
  assert.equal(s.gate.isMuted(), false);
});

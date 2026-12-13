// Módulo B · micrófono y voz sin navegador: SpeechRecognition y voces simuladas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SpeechGate, isEcho } from "../src/modules/communication/speech-gate.ts";
import { normalizeText } from "../src/modules/communication/text.ts";
import { WebSpeechTranscriber, type RecognitionLike, type RecognitionResultEvent } from "../src/modules/communication/transcribers.ts";
import { pickVoice } from "../src/modules/communication/synthesizers.ts";

function clock(start = 10_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

test("el micrófono se cierra mientras la app habla y un rato después", () => {
  const c = clock();
  const g = new SpeechGate({ tailMs: 600, minWords: 1 }, c.now);
  g.begin("Unas milanesas, pero sin puré");
  assert.equal(g.check("¿Qué querés comer hoy?"), "speaking");
  g.end();
  assert.equal(g.check("¿Qué querés comer hoy?"), "tail");
  c.advance(700);
  assert.equal(g.check("¿Qué querés comer hoy?"), null);
});

test("descarta muletillas pero acepta preguntas de una palabra", () => {
  const g = new SpeechGate(undefined, clock().now);
  assert.equal(g.check("eh bueno"), "filler");
  assert.equal(g.check("Sí"), "filler");
  assert.equal(g.check("¿Comiste?"), null);
});

test("descarta el eco de lo que la app acaba de decir", () => {
  const c = clock();
  const g = new SpeechGate({ tailMs: 0, minWords: 1 }, c.now);
  g.begin("Dale, poneme el partido de Racing");
  g.end();
  c.advance(10);
  assert.equal(g.check("poneme el partido"), "echo");
  assert.equal(g.check("¿Quién juega hoy?"), null);
});

test("descarta el mismo final repetido en menos de 3 s", () => {
  const c = clock();
  const g = new SpeechGate(undefined, c.now);
  assert.equal(g.check("¿Querés un mate?"), null);
  c.advance(500);
  assert.equal(g.check("¿Querés un mate?"), "duplicate");
  c.advance(4000);
  assert.equal(g.check("¿Querés un mate?"), null);
});

test("isEcho no confunde preguntas distintas con palabras sueltas en común", () => {
  assert.equal(isEcho(normalizeText("qué querés hacer el fin de semana"), normalizeText("Ver el partido")), false);
});

// ---------- WebSpeechTranscriber con SpeechRecognition simulado ----------

class FakeRecognition implements RecognitionLike {
  lang = "";
  continuous = false;
  interimResults = false;
  starts = 0;
  throwOnStart = false;
  onstart: (() => void) | null = null;
  onresult: ((ev: RecognitionResultEvent) => void) | null = null;
  onerror: ((ev: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start() {
    this.starts++;
    if (this.throwOnStart) throw new Error("InvalidStateError");
    this.onstart?.();
  }
  stop() {}
  abort() {}
  result(index: number, text: string, isFinal: boolean) {
    const results: RecognitionResultEvent["results"] = { length: index + 1 } as never;
    (results as unknown as Record<number, unknown>)[index] = { isFinal, 0: { transcript: text } };
    this.onresult?.({ resultIndex: index, results });
  }
}

function setup(silenceMs = 1000) {
  const rec = new FakeRecognition();
  const gate = new SpeechGate({ tailMs: 600, minWords: 1 });
  const t = new WebSpeechTranscriber({ silenceMs, gate, createRecognition: () => rec });
  const heard: [string, boolean][] = [];
  t.subscribe((text, final) => heard.push([text, final]));
  return { rec, gate, t, heard };
}

test("transcriptor: el final de Chrome llega como pregunta", (ctx) => {
  ctx.mock.timers.enable({ apis: ["setTimeout"] });
  const { rec, t, heard } = setup();
  t.start();
  assert.equal(rec.lang, "es-AR");
  rec.result(0, "qué querés", false);
  rec.result(0, "¿Qué querés comer?", true);
  assert.deepEqual(heard, [["qué querés", false], ["¿Qué querés comer?", true]]);
  t.stop();
});

test("transcriptor: cierra la frase por silencio y no la repite cuando Chrome la confirma", (ctx) => {
  ctx.mock.timers.enable({ apis: ["setTimeout"] });
  const { rec, t, heard } = setup(1000);
  t.start();
  rec.result(0, "¿Querés un mate?", false);
  ctx.mock.timers.tick(1000);
  rec.result(0, "¿Querés un mate?", true);
  assert.deepEqual(heard.filter(([, f]) => f), [["¿Querés un mate?", true]]);
  t.stop();
});

test("transcriptor: ignora lo que oye mientras la app habla", (ctx) => {
  ctx.mock.timers.enable({ apis: ["setTimeout"] });
  const { rec, gate, t, heard } = setup();
  t.start();
  gate.begin("Unas milanesas");
  rec.result(0, "unas milanesas", false);
  rec.result(0, "unas milanesas", true);
  gate.end();
  assert.deepEqual(heard, []);
  assert.equal(t.lastDrop?.reason, "speaking");
  t.stop();
});

test("transcriptor: se reinicia cuando Chrome corta, con espera creciente si falla", (ctx) => {
  ctx.mock.timers.enable({ apis: ["setTimeout"] });
  const { rec, t } = setup();
  t.start();
  assert.equal(rec.starts, 1);
  rec.onend?.();
  assert.equal(t.status, "restarting");
  ctx.mock.timers.tick(250);
  assert.equal(rec.starts, 2);
  rec.onerror?.({ error: "network" });
  rec.onend?.();
  ctx.mock.timers.tick(250);
  assert.equal(rec.starts, 2, "con una falla espera más de 250 ms");
  ctx.mock.timers.tick(250);
  assert.equal(rec.starts, 3);
  t.stop();
});

test("transcriptor: si start() tira InvalidStateError, reintenta", (ctx) => {
  ctx.mock.timers.enable({ apis: ["setTimeout"] });
  const { rec, t } = setup();
  rec.throwOnStart = true;
  t.start();
  rec.throwOnStart = false;
  ctx.mock.timers.tick(500);
  assert.equal(rec.starts, 2);
  assert.equal(t.status, "listening");
  t.stop();
});

test("transcriptor: sin permiso de micrófono no entra en bucle", (ctx) => {
  ctx.mock.timers.enable({ apis: ["setTimeout"] });
  const { rec, t } = setup();
  t.start();
  rec.onerror?.({ error: "not-allowed" });
  rec.onend?.();
  ctx.mock.timers.tick(10_000);
  assert.equal(rec.starts, 1);
  assert.equal(t.status, "blocked");
});

// ---------- Elección de voz ----------

const v = (name: string, lang: string, localService = false) => ({ name, lang, localService });

test("pickVoice prefiere es-AR, después Latinoamérica, después España", () => {
  const voices = [v("Samantha", "en-US", true), v("Mónica", "es-ES", true), v("Google español de Estados Unidos", "es-US"), v("Diego", "es-AR", true)];
  assert.equal(pickVoice(voices)?.name, "Diego");
  assert.equal(pickVoice(voices.slice(0, 3))?.name, "Google español de Estados Unidos");
  assert.equal(pickVoice(voices.slice(0, 2))?.name, "Mónica");
  assert.equal(pickVoice([v("Samantha", "en-US")]), null);
});

test("pickVoice respeta la voz elegida a mano", () => {
  const voices = [v("Diego", "es-AR"), v("Paulina", "es-MX")];
  assert.equal(pickVoice(voices, "Paulina")?.name, "Paulina");
  assert.equal(pickVoice(voices, "No existe")?.name, "Diego");
});

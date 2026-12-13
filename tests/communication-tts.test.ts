// Módulo B · voz de Gemini en el servidor (sin red: fetch simulado).
import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeAudio, geminiSpeak, geminiTtsConfig, pcmToWav } from "../src/modules/communication/server/gemini-tts.ts";

test("config: solo con TTS_PROVIDER=gemini y una clave; voz según género", () => {
  assert.equal(geminiTtsConfig({ TTS_PROVIDER: "browser", LLM_API_KEY: "k" }), null);
  assert.equal(geminiTtsConfig({ TTS_PROVIDER: "gemini" }), null);
  assert.equal(geminiTtsConfig({ TTS_PROVIDER: "gemini", LLM_API_KEY: "k" })?.voice, "Charon");
  assert.equal(geminiTtsConfig({ TTS_PROVIDER: "gemini", LLM_API_KEY: "k", VOICE_GENDER: "female" })?.voice, "Kore");
  assert.equal(geminiTtsConfig({ TTS_PROVIDER: "gemini", GEMINI_API_KEY: "g", LLM_API_KEY: "k" })?.apiKey, "g");
});

test("pcmToWav arma una cabecera WAV válida", () => {
  const wav = pcmToWav(Buffer.alloc(480), 24000);
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.toString("ascii", 8, 12), "WAVE");
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.length, 44 + 480);
});

test("decodeAudio envuelve PCM crudo y deja pasar WAV", () => {
  const data = Buffer.alloc(10).toString("base64");
  assert.equal(decodeAudio({ mimeType: "audio/L16;codec=pcm;rate=24000", data }).contentType, "audio/wav");
  assert.equal(decodeAudio({ mimeType: "audio/wav", data }).audio.length, 10);
  assert.throws(() => decodeAudio({}), /no devolvió audio/);
});

test("geminiSpeak pide audio con la voz configurada", async () => {
  let sent: Record<string, unknown> = {};
  const fakeFetch = (async (_url: string, init: RequestInit) => {
    sent = JSON.parse(String(init.body));
    return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/wav", data: "AAAA" } }] } }] });
  }) as unknown as typeof fetch;
  const r = await geminiSpeak("Dale", { apiKey: "k", model: "m", voice: "Charon", timeoutMs: 1000 }, fakeFetch);
  assert.equal(r.contentType, "audio/wav");
  assert.match(JSON.stringify(sent), /Charon/);
  assert.match(JSON.stringify(sent), /Dale/);
});

// Módulo B · SOLO SERVIDOR · Dueño: Integrante 2.
// POST /api/suggest y POST /api/speak (contrato en src/contracts/api.ts).

import type { ConversationContext, IntentOption, SpeakRequest, SuggestResponse } from "../../../contracts/index.ts";
import { HttpError, readJson, sendJson, type Route } from "../../../../server/http.ts";
import type { ServerEnv } from "../../../../server/env.ts";
import { suggestTexts } from "./llm.ts";
import { geminiSpeak, geminiTtsConfig } from "./gemini-tts.ts";

const FALLBACK = ["Sí", "No", "Repetí la pregunta", "Dame un momento"];
const SPEAK_TIMEOUT_MS = 6000;
const MAX_SPEAK_CHARS = 300;

/** Valida lo mínimo para no mandarle basura al LLM. */
export function validateContext(body: unknown): ConversationContext {
  const ctx = body as Partial<ConversationContext> | null;
  if (!ctx || typeof ctx.transcript !== "string" || !ctx.transcript.trim()) throw new HttpError(400, "Falta transcript");
  if (!ctx.profile || typeof ctx.profile.name !== "string") throw new HttpError(400, "Falta profile");
  return {
    ...ctx,
    transcript: ctx.transcript.slice(0, 500),
    turns: Array.isArray(ctx.turns) ? ctx.turns.slice(-6) : [],
    rejected: Array.isArray(ctx.rejected) ? ctx.rejected.filter((r) => typeof r === "string") : [],
    locale: "es-AR",
    localTime: typeof ctx.localTime === "string" ? ctx.localTime : new Date().toLocaleString("es-AR"),
  } as ConversationContext;
}

/**
 * Qué voz informar en /api/health. El contrato solo conoce "browser" | "elevenlabs":
 * "elevenlabs" significa "hay voz en el servidor" (ElevenLabs o Gemini), así el navegador
 * usa ClonedVoiceSynthesizer, que pide el audio a /api/speak y cae a la voz local si falla.
 * Para usarlo, server/index.ts (Integrante 4) cambia una línea:
 *   tts: serverVoiceHealth(env),
 */
export function serverVoiceHealth(env: ServerEnv): "browser" | "elevenlabs" {
  if (geminiTtsConfig()) return "elevenlabs";
  return env.tts.provider === "elevenlabs" && env.tts.apiKey ? "elevenlabs" : "browser";
}

export function communicationRoutes(env: ServerEnv): Route[] {
  const gemini = geminiTtsConfig();
  return [
    {
      method: "POST",
      path: "/api/suggest",
      handler: async (req, res) => {
        const ctx = validateContext(await readJson(req));
        const started = Date.now();
        let provider: SuggestResponse["provider"] = "fallback";
        let texts = FALLBACK;
        let note = "";
        let model = env.llm.model;
        try {
          const r = await suggestTexts(ctx, env.llm);
          texts = r.texts;
          provider = r.provider;
          model = r.model ?? model;
        } catch (err) {
          note = ` · motivo: ${(err as Error).message}`;
        }
        const latencyMs = Date.now() - started;
        const log = provider === "fallback" ? console.warn : console.info;
        log(`[suggest] ${provider} ${model || "-"} ${latencyMs} ms · "${ctx.transcript.slice(0, 60)}"${note}`);

        const stamp = Date.now().toString(36);
        const options: IntentOption[] = texts.map((text, i) => ({
          id: `ans-${stamp}-${i}`,
          kind: "SPEAK",
          label: text,
          source: provider === "fallback" ? "fallback" : "llm",
          score: 1 - i * 0.1,
          payload: { text },
        }));
        const body: SuggestResponse = { options, provider, latencyMs };
        sendJson(res, 200, body);
      },
    },
    {
      method: "POST",
      path: "/api/speak",
      handler: async (req, res) => {
        const { text } = await readJson<SpeakRequest>(req);
        if (typeof text !== "string" || !text.trim()) throw new HttpError(400, "Falta text");
        const started = Date.now();
        if (gemini) {
          try {
            const { audio, contentType } = await geminiSpeak(text.slice(0, MAX_SPEAK_CHARS), gemini);
            console.info(`[speak] gemini ${gemini.voice} ${Date.now() - started} ms · ${audio.length} bytes`);
            res.writeHead(200, { "Content-Type": contentType });
            res.end(audio);
            return;
          } catch (err) {
            console.warn(`[speak] gemini falló en ${Date.now() - started} ms: ${(err as Error).message}`);
            return sendJson(res, 502, { error: "Gemini TTS no respondió" });
          }
        }
        const t = env.tts;
        if (t.provider !== "elevenlabs" || !t.apiKey || !t.voiceId) {
          return sendJson(res, 501, { error: "Sin voz en el servidor: usar la voz del navegador" });
        }
        try {
          // /stream empieza a mandar audio antes de terminar de generarlo.
          const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${t.voiceId}/stream`, {
            method: "POST",
            headers: { "xi-api-key": t.apiKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
            body: JSON.stringify({ text: text.slice(0, MAX_SPEAK_CHARS), model_id: t.modelId }),
            signal: AbortSignal.timeout(SPEAK_TIMEOUT_MS),
          });
          if (!r.ok) {
            console.warn(`[speak] ElevenLabs ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
            return sendJson(res, 502, { error: `ElevenLabs ${r.status}` });
          }
          const audio = Buffer.from(await r.arrayBuffer());
          console.info(`[speak] elevenlabs ${Date.now() - started} ms · ${audio.length} bytes`);
          res.writeHead(200, { "Content-Type": "audio/mpeg" });
          res.end(audio);
        } catch (err) {
          console.warn(`[speak] falló en ${Date.now() - started} ms: ${(err as Error).message}`);
          sendJson(res, 504, { error: "ElevenLabs no respondió" });
        }
      },
    },
  ];
}

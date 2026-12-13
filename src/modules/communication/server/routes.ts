// Módulo B · SOLO SERVIDOR · Dueño: Integrante 2.
// POST /api/suggest y POST /api/speak (contrato en src/contracts/api.ts).

import type { ConversationContext, IntentOption, SpeakRequest, SuggestResponse } from "../../../contracts/index.ts";
import { readJson, sendJson, type Route } from "../../../../server/http.ts";
import type { ServerEnv } from "../../../../server/env.ts";
import { suggestTexts } from "./llm.ts";

const FALLBACK = ["Sí", "No", "Repetí la pregunta", "Dame un momento"];

export function communicationRoutes(env: ServerEnv): Route[] {
  return [
    {
      method: "POST",
      path: "/api/suggest",
      handler: async (req, res) => {
        const ctx = await readJson<ConversationContext>(req);
        const started = Date.now();
        let provider: SuggestResponse["provider"] = "fallback";
        let texts = FALLBACK;
        try {
          const r = await suggestTexts(ctx, env.llm);
          texts = r.texts;
          provider = r.provider;
        } catch (err) {
          console.warn("[suggest] fallback:", (err as Error).message);
        }
        const stamp = Date.now().toString(36);
        const options: IntentOption[] = texts.map((text, i) => ({
          id: `ans-${stamp}-${i}`,
          kind: "SPEAK",
          label: text,
          source: provider === "fallback" ? "fallback" : "llm",
          score: 1 - i * 0.1,
          payload: { text },
        }));
        const body: SuggestResponse = { options, provider, latencyMs: Date.now() - started };
        sendJson(res, 200, body);
      },
    },
    {
      method: "POST",
      path: "/api/speak",
      handler: async (req, res) => {
        const { text } = await readJson<SpeakRequest>(req);
        const t = env.tts;
        if (t.provider !== "elevenlabs" || !t.apiKey || !t.voiceId) {
          return sendJson(res, 501, { error: "TTS_PROVIDER no es elevenlabs: usar la voz del navegador" });
        }
        // TODO(Integrante 2): probar latencia; si hace falta, usar el endpoint /stream.
        const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${t.voiceId}`, {
          method: "POST",
          headers: { "xi-api-key": t.apiKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
          body: JSON.stringify({ text, model_id: t.modelId }),
        });
        if (!r.ok) return sendJson(res, 502, { error: `ElevenLabs ${r.status}` });
        res.writeHead(200, { "Content-Type": "audio/mpeg" });
        res.end(Buffer.from(await r.arrayBuffer()));
      },
    },
  ];
}

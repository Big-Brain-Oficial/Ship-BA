// Módulo B · SOLO SERVIDOR · Voz genérica de Gemini (TTS). Dueño: Integrante 2.
// Misma voz en cualquier compu (no depende de las voces instaladas). Necesita internet:
// si falla, el navegador usa su voz local. Las urgencias siempre van por la voz local.

export interface GeminiTtsConfig {
  apiKey: string;
  model: string;
  voice: string;
  timeoutMs: number;
}

/** Voces prediseñadas de Gemini por género (ver la lista completa en la documentación de Gemini). */
export const GEMINI_VOICES = { male: "Charon", female: "Kore" } as const;

/** Lee la configuración directo del entorno: server/env.ts es del Integrante 4. */
export function geminiTtsConfig(e: NodeJS.ProcessEnv = process.env): GeminiTtsConfig | null {
  if (e.TTS_PROVIDER !== "gemini") return null;
  const apiKey = e.GEMINI_API_KEY || e.LLM_API_KEY || "";
  if (!apiKey) return null;
  const gender = e.VOICE_GENDER === "female" ? "female" : "male";
  return {
    apiKey,
    model: e.GEMINI_TTS_MODEL || "gemini-3.8-flash-lite-tts",
    voice: e.GEMINI_TTS_VOICE || GEMINI_VOICES[gender],
    timeoutMs: Number(e.GEMINI_TTS_TIMEOUT_MS || 6000),
  };
}

/** Indicación de estilo: Gemini TTS sigue instrucciones en lenguaje natural. */
export function ttsPrompt(text: string): string {
  return `Leé en voz alta, en español rioplatense, con tono tranquilo y natural, solo este texto: ${text}`;
}

/** Envuelve PCM 16 bits mono en un WAV (por si la API devuelve audio/L16 crudo). */
export function pcmToWav(pcm: Buffer, sampleRate = 24000): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Convierte la respuesta de Gemini en { audio, contentType } listo para el navegador. */
export function decodeAudio(inline: { mimeType?: string; data?: string }): { audio: Buffer; contentType: string } {
  if (!inline.data) throw new Error("Gemini no devolvió audio");
  const raw = Buffer.from(inline.data, "base64");
  const mime = (inline.mimeType ?? "").toLowerCase();
  if (mime.includes("l16") || mime.includes("pcm")) {
    const rate = Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000);
    return { audio: pcmToWav(raw, rate), contentType: "audio/wav" };
  }
  return { audio: raw, contentType: mime || "audio/wav" };
}

export async function geminiSpeak(
  text: string,
  cfg: GeminiTtsConfig,
  fetchFn: typeof fetch = fetch,
): Promise<{ audio: Buffer; contentType: string }> {
  const res = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": cfg.apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: ttsPrompt(text) }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.voice } } },
      },
    }),
    signal: AbortSignal.timeout(cfg.timeoutMs),
  });
  if (!res.ok) throw new Error(`Gemini TTS ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[];
  };
  const inline = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  return decodeAudio(inline ?? {});
}

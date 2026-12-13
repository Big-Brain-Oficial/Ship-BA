// Módulo B · Texto a voz. Dueño: Integrante 2.
// P0: voz genérica del navegador (sin red). P2: voz clonada vía /api/speak (ElevenLabs).

import type { SpeechSynthesizer } from "../../contracts/index.ts";

export class BrowserSpeechSynthesizer implements SpeechSynthesizer {
  readonly kind = "browser" as const;

  speak(text: string, opts: { urgent?: boolean } = {}): Promise<void> {
    return new Promise((resolve) => {
      if (typeof speechSynthesis === "undefined") return resolve();
      speechSynthesis.cancel();
      if (opts.urgent) beep();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "es-AR";
      const voice =
        speechSynthesis.getVoices().find((v) => v.lang === "es-AR") ??
        speechSynthesis.getVoices().find((v) => v.lang.startsWith("es"));
      if (voice) u.voice = voice;
      u.rate = 1.05;
      u.onend = () => resolve();
      u.onerror = () => resolve();
      speechSynthesis.speak(u);
    });
  }

  cancel(): void {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }
}

/**
 * Voz clonada. Pide el audio al servidor y lo guarda en memoria (prefetch),
 * así al confirmar suena al instante. Si el servidor responde 501 o falla, usa la voz del navegador.
 * Las urgencias SIEMPRE van por la voz local.
 */
export class ClonedVoiceSynthesizer implements SpeechSynthesizer {
  readonly kind = "elevenlabs" as const;
  private cache = new Map<string, Promise<Blob | null>>();
  private audio: HTMLAudioElement | null = null;
  private fallback = new BrowserSpeechSynthesizer();

  constructor(private apiBase = "") {}

  prefetch(texts: string[]): void {
    for (const t of texts) if (!this.cache.has(t)) this.cache.set(t, this.fetchAudio(t));
  }

  async speak(text: string, opts: { urgent?: boolean } = {}): Promise<void> {
    if (opts.urgent) return this.fallback.speak(text, opts);
    const blob = await (this.cache.get(text) ?? this.fetchAudio(text));
    if (!blob) return this.fallback.speak(text);
    return new Promise((resolve) => {
      this.audio = new Audio(URL.createObjectURL(blob));
      this.audio.onended = () => resolve();
      this.audio.onerror = () => resolve();
      void this.audio.play();
    });
  }

  cancel(): void {
    this.audio?.pause();
    this.fallback.cancel();
  }

  private async fetchAudio(text: string): Promise<Blob | null> {
    try {
      const res = await fetch(`${this.apiBase}/api/speak`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      return res.ok ? await res.blob() : null;
    } catch {
      return null;
    }
  }
}

/** Aviso sonoro corto para la ayuda urgente (WebAudio, sin archivos). */
export function beep(freq = 880, ms = 250): void {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.value = 0.15;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + ms / 1000);
  } catch {
    /* sin audio */
  }
}

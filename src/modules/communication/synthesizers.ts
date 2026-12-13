// Módulo B · Texto a voz. Dueño: Integrante 2.
// P0: voz genérica del navegador (sin red). P2: voz clonada vía /api/speak (ElevenLabs).

import type { SpeechSynthesizer } from "../../contracts/index.ts";
import { speechGate, type SpeechGate } from "./speech-gate.ts";

/** Lo que necesitamos de una voz del navegador (SpeechSynthesisVoice). */
export interface VoiceLike {
  name: string;
  lang: string;
  localService: boolean;
}

/** Para elegir una voz a mano en la notebook de la demo: localStorage.setItem(VOICE_STORAGE_KEY, "<nombre>"). */
export const VOICE_STORAGE_KEY = "hco.voice";
/** "male" | "female": localStorage.setItem(VOICE_GENDER_KEY, "female") para probar la otra. */
export const VOICE_GENDER_KEY = "hco.voiceGender";

export type VoiceGender = "male" | "female";
/** Juan es hombre: voz masculina por defecto. */
export const DEFAULT_VOICE_GENDER: VoiceGender = "male";

/**
 * El navegador no dice el género de una voz: se deduce por el nombre.
 * Nombres de voces en español comunes en Windows (SAPI y Edge "Natural"), macOS, Android y Google.
 * ⚠ La lista es una heurística: lo que hay depende de la máquina. Ver hcoVoices() en la consola.
 */
const MALE_NAMES = ["pablo", "raul", "jorge", "tomas", "alvaro", "gonzalo", "diego", "carlos", "jose", "andres", "gerardo", "juan", "alonso", "enrique", "federico", "mateo", "liam"];
const FEMALE_NAMES = ["helena", "laura", "sabina", "elena", "paulina", "monica", "lucia", "elvira", "dalia", "ximena", "marisol", "paloma", "isabela", "conchita", "penelope", "lupe", "google"];

export function guessGender(name: string): VoiceGender | null {
  const n = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (MALE_NAMES.some((m) => new RegExp(`\\b${m}\\b`).test(n))) return "male";
  if (FEMALE_NAMES.some((f) => new RegExp(`\\b${f}\\b`).test(n))) return "female";
  return null;
}

/**
 * Ordena las voces en español: primero el género pedido, después rioplatense,
 * latinoamericanas y España. A igualdad, prefiere voces locales (andan sin internet,
 * clave para las urgencias).
 */
export function pickVoice<T extends VoiceLike>(
  voices: readonly T[],
  preferredName?: string | null,
  gender: VoiceGender | null = DEFAULT_VOICE_GENDER,
): T | null {
  if (preferredName) {
    const exact = voices.find((v) => v.name === preferredName);
    if (exact) return exact;
  }
  const rank = (v: VoiceLike): number => {
    const lang = v.lang.replace("_", "-").toLowerCase();
    if (!lang.startsWith("es")) return -1;
    let region = 1;
    if (lang === "es-ar") region = 5;
    else if (lang === "es-419" || lang === "es-uy") region = 4;
    else if (lang === "es-es") region = 2;
    else if (lang.startsWith("es-")) region = 3;
    const g = gender ? guessGender(v.name) : null;
    const genderScore = !gender || !g ? 0 : g === gender ? 100 : -100;
    return 1000 + genderScore + region * 10 + (v.localService ? 1 : 0);
  };
  let best: T | null = null;
  let bestRank = -1;
  for (const v of voices) {
    const r = rank(v);
    if (r > bestRank) {
      best = v;
      bestRank = r;
    }
  }
  return bestRank >= 0 ? best : null;
}

/** Voces en español disponibles, para elegir en la consola: listSpanishVoices(). */
export function listSpanishVoices(): { name: string; lang: string; local: boolean; gender: VoiceGender | null }[] {
  if (typeof speechSynthesis === "undefined") return [];
  return speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith("es"))
    .map((v) => ({ name: v.name, lang: v.lang, local: v.localService, gender: guessGender(v.name) }));
}

function stored(key: string): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storedGender(): VoiceGender {
  const g = stored(VOICE_GENDER_KEY);
  return g === "female" || g === "male" ? g : DEFAULT_VOICE_GENDER;
}

/** Tope de espera por si Chrome nunca dispara onend (pasa con speechSynthesis). */
export function speechTimeoutMs(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return 3000 + words * 700;
}

export class BrowserSpeechSynthesizer implements SpeechSynthesizer {
  readonly kind = "browser" as const;
  private voice: SpeechSynthesisVoice | null = null;
  private pending: (() => void) | null = null;

  constructor(private gate: SpeechGate = speechGate) {
    installAudioUnlock();
    if (typeof speechSynthesis === "undefined") return;
    // Chrome carga las voces de forma asíncrona: la primera llamada a getVoices() viene vacía.
    this.loadVoice();
    speechSynthesis.addEventListener?.("voiceschanged", () => this.loadVoice());
  }

  get voiceName(): string | null {
    return this.voice?.name ?? null;
  }

  speak(text: string, opts: { urgent?: boolean } = {}): Promise<void> {
    if (typeof speechSynthesis === "undefined") return Promise.resolve();
    this.cancel();
    if (opts.urgent) beep();
    if (!this.voice) this.loadVoice();
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = this.voice?.lang ?? "es-AR";
      if (this.voice) u.voice = this.voice;
      u.rate = 1.05;
      this.gate.begin(text);
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.pending = null;
        this.gate.end();
        resolve();
      };
      const timer = setTimeout(finish, speechTimeoutMs(text));
      this.pending = finish;
      u.onend = finish;
      u.onerror = finish;
      // Chrome descarta utterances que el recolector de basura se lleva antes de terminar.
      (globalThis as { __hcoUtterance?: SpeechSynthesisUtterance }).__hcoUtterance = u;
      speechSynthesis.speak(u);
    });
  }

  cancel(): void {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    this.pending?.();
  }

  private loadVoice(): void {
    this.voice = pickVoice(speechSynthesis.getVoices(), stored(VOICE_STORAGE_KEY), storedGender());
  }
}

/**
 * Voz clonada. Pide el audio al servidor y lo guarda en memoria (prefetch),
 * así al confirmar suena al instante. Si el servidor responde 501 o falla, o si
 * Chrome bloquea la reproducción, usa la voz del navegador.
 * Las urgencias SIEMPRE van por la voz local.
 */
export class ClonedVoiceSynthesizer implements SpeechSynthesizer {
  readonly kind = "elevenlabs" as const;
  private static readonly MAX_CACHE = 8;
  private cache = new Map<string, Promise<Blob | null>>();
  private audio: HTMLAudioElement | null = null;
  private pending: (() => void) | null = null;
  /** Sube con cada cancel(): si se canceló mientras se esperaba el audio, no se reproduce. */
  private generation = 0;
  private fallback: BrowserSpeechSynthesizer;

  constructor(
    private apiBase = "",
    private gate: SpeechGate = speechGate,
  ) {
    this.fallback = new BrowserSpeechSynthesizer(gate);
  }

  prefetch(texts: string[]): void {
    for (const t of texts) if (!this.cache.has(t)) this.cache.set(t, this.fetchAudio(t));
    // Se queda con lo más nuevo: las opciones de preguntas viejas ya no se van a decir.
    while (this.cache.size > ClonedVoiceSynthesizer.MAX_CACHE) {
      const oldest = this.cache.keys().next().value as string;
      this.cache.delete(oldest);
    }
  }

  async speak(text: string, opts: { urgent?: boolean } = {}): Promise<void> {
    if (opts.urgent) return this.fallback.speak(text, opts);
    this.cancel();
    const gen = this.generation;
    const blob = await (this.cache.get(text) ?? this.fetchAudio(text));
    if (gen !== this.generation) return;
    if (!blob) return this.fallback.speak(text);
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    this.audio = audio;
    this.gate.begin(text);
    const played = await new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.pending = null;
        this.gate.end();
        URL.revokeObjectURL(url);
        resolve(ok);
      };
      const timer = setTimeout(() => finish(true), speechTimeoutMs(text) + 2000);
      this.pending = () => finish(true);
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      // Si Chrome bloquea el audio (no hubo clic antes), play() rechaza y nunca llega onended.
      audio.play().catch((err: Error) => {
        console.warn("[communication] no pude reproducir la voz clonada:", err.message);
        finish(false);
      });
    });
    if (!played && gen === this.generation) return this.fallback.speak(text);
  }

  cancel(): void {
    this.generation++;
    this.audio?.pause();
    this.audio = null;
    this.pending?.();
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

// ---------- Audio del navegador ----------

let sharedCtx: AudioContext | null = null;
let unlockInstalled = false;

function audioContext(): AudioContext | null {
  if (typeof AudioContext === "undefined") return null;
  sharedCtx ??= new AudioContext();
  return sharedCtx;
}

/**
 * Chrome no deja sonar audio hasta que la persona hace un clic o toca una tecla, y los
 * gestos con los ojos no cuentan. Con el primer clic o tecla (por ejemplo, el de empezar
 * la calibración) se desbloquean el AudioContext y speechSynthesis.
 */
export function installAudioUnlock(): void {
  if (unlockInstalled || typeof window === "undefined") return;
  unlockInstalled = true;
  // Para elegir voz en la notebook de la demo desde la consola: hcoVoices()
  Object.assign(window, { hcoVoices: listSpanishVoices });
  const unlock = () => {
    void audioContext()?.resume();
    if (typeof speechSynthesis !== "undefined") {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      speechSynthesis.speak(u);
    }
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock, true);
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
}

/** Aviso sonoro corto para la ayuda urgente (WebAudio, sin archivos). */
export function beep(freq = 880, ms = 250): void {
  try {
    const ctx = audioContext();
    if (!ctx) return;
    void ctx.resume();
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

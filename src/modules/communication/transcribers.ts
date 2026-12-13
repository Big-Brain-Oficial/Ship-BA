// Módulo B · Voz a texto. Dueño: Integrante 2.

import type { Transcriber } from "../../contracts/index.ts";
import { speechGate, type DropReason, type SpeechGate } from "./speech-gate.ts";

type Listener = (text: string, final: boolean) => void;

/** Harness y respaldo: alguien tipea la pregunta. */
export class TextTranscriber implements Transcriber {
  readonly kind = "text" as const;
  private listeners = new Set<Listener>();
  start(): void {}
  stop(): void {}
  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  submit(text: string): void {
    const t = text.trim();
    if (t) for (const l of this.listeners) l(t, true);
  }
}

export type TranscriberStatus = "stopped" | "listening" | "restarting" | "blocked" | "unsupported";

/** Lo mínimo de SpeechRecognition que usamos (para poder simularlo en tests). */
export interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onresult: ((ev: RecognitionResultEvent) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}

/** Tecla de respaldo para pausar o reanudar la escucha (no la usa nadie más: F y H son del core). */
export const MUTE_KEY = "m";

export interface WebSpeechOptions {
  /** Sin texto parcial nuevo durante este tiempo, la frase se da por terminada (Chrome a veces tarda 2 s). */
  silenceMs: number;
  gate: SpeechGate;
  /** Constructor de SpeechRecognition; por defecto, el del navegador. */
  createRecognition?: () => RecognitionLike | null;
  /** Escuchar la tecla M para pausar la escucha. */
  muteKey: boolean;
}

/** Errores que no se arreglan reintentando: falta permiso o no hay micrófono. */
const FATAL_ERRORS = new Set(["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported"]);
const MAX_BACKOFF_MS = 5000;

function browserRecognition(): RecognitionLike | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, (new () => RecognitionLike) | undefined>;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

/**
 * Web Speech API (Chrome) en es-AR.
 * - Se reinicia sola cuando Chrome corta la sesión, con espera creciente si hay errores.
 * - No reintenta si falta el permiso del micrófono: avisa con el estado "blocked".
 * - Descarta lo que se oye mientras la app habla (speechGate), frases de 1 palabra y el eco.
 * - Da la frase por terminada tras `silenceMs` sin cambios, sin esperar a Chrome.
 * Ojo: el audio va a los servidores de Google; necesita internet.
 */
export class WebSpeechTranscriber implements Transcriber {
  readonly kind = "webspeech" as const;
  status: TranscriberStatus = "stopped";
  /** Último motivo por el que se descartó una frase (para el panel de pruebas). */
  lastDrop: { text: string; reason: DropReason } | null = null;

  private listeners = new Set<Listener>();
  private statusListeners = new Set<(s: TranscriberStatus) => void>();
  private rec: RecognitionLike | null = null;
  private active = false;
  private failures = 0;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  /** Índices de resultados que ya cerramos nosotros por silencio: su final de Chrome se ignora. */
  private forced = new Set<number>();
  private opts: WebSpeechOptions;

  constructor(opts: Partial<WebSpeechOptions> = {}) {
    this.opts = { silenceMs: 1000, gate: speechGate, muteKey: true, ...opts };
  }

  private onKey = (ev: KeyboardEvent): void => {
    if (ev.key.toLowerCase() !== MUTE_KEY || ev.repeat) return;
    const target = ev.target as HTMLElement | null;
    // No interferir con quien tipea la pregunta en el panel de pruebas.
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
    const muted = this.opts.gate.toggleMuted();
    console.info(`[communication] escucha ${muted ? "en pausa" : "activa"} (tecla M)`);
  };

  start(): void {
    if (this.active) return;
    this.rec = (this.opts.createRecognition ?? browserRecognition)();
    if (!this.rec) {
      console.warn("[communication] Web Speech no disponible (¿no es Chrome?): usar TextTranscriber");
      this.setStatus("unsupported");
      return;
    }
    const rec = this.rec;
    rec.lang = "es-AR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onstart = () => this.setStatus("listening");
    rec.onresult = (ev) => this.handleResult(ev);
    rec.onerror = (ev) => this.handleError(ev.error);
    rec.onend = () => this.handleEnd();
    this.active = true;
    this.failures = 0;
    if (this.opts.muteKey && typeof window !== "undefined") window.addEventListener("keydown", this.onKey);
    this.launch();
  }

  stop(): void {
    this.active = false;
    this.clearTimers();
    if (typeof window !== "undefined") window.removeEventListener("keydown", this.onKey);
    try {
      this.rec?.stop();
    } catch {
      /* ya estaba parado */
    }
    this.setStatus("stopped");
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  onStatus(l: (s: TranscriberStatus) => void): () => void {
    this.statusListeners.add(l);
    return () => this.statusListeners.delete(l);
  }

  private launch(): void {
    if (!this.active || !this.rec) return;
    try {
      this.rec.start();
    } catch (err) {
      // InvalidStateError si Chrome todavía no terminó de cerrar la sesión anterior.
      console.warn("[communication] no pude arrancar el reconocimiento:", (err as Error).message);
      this.failures++;
      this.scheduleRestart();
    }
  }

  private handleResult(ev: RecognitionResultEvent): void {
    this.failures = 0;
    let interim = "";
    let interimIndex = -1;
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (!r) continue;
      const text = r[0].transcript.trim();
      if (r.isFinal) {
        if (this.forced.delete(i)) continue;
        this.emitFinal(text);
      } else if (text) {
        interim += (interim ? " " : "") + text;
        interimIndex = i;
      }
    }
    if (!interim) return;
    if (this.opts.gate.isClosed()) return;
    this.emit(interim, false);
    // Fin de frase propio: si en silenceMs no llega nada nuevo, la cerramos nosotros.
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    this.silenceTimer = setTimeout(() => {
      this.silenceTimer = null;
      this.forced.add(interimIndex);
      this.emitFinal(interim);
    }, this.opts.silenceMs);
  }

  private emitFinal(text: string): void {
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
    if (!text) return;
    const reason = this.opts.gate.check(text);
    if (reason) {
      this.lastDrop = { text, reason };
      return;
    }
    this.emit(text, true);
  }

  private handleError(error: string): void {
    if (FATAL_ERRORS.has(error)) {
      console.warn(`[communication] micrófono bloqueado (${error}): dar permiso en Chrome o usar la pregunta tipeada`);
      this.active = false;
      this.setStatus("blocked");
      return;
    }
    // "no-speech" y "aborted" son normales; "network" y otros cuentan como falla.
    if (error !== "no-speech" && error !== "aborted") this.failures++;
  }

  private handleEnd(): void {
    // Los índices de resultados vuelven a 0 en la sesión nueva.
    this.forced.clear();
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
    if (this.active) this.scheduleRestart();
  }

  private scheduleRestart(): void {
    if (!this.active || this.restartTimer) return;
    this.setStatus("restarting");
    const delay = Math.min(MAX_BACKOFF_MS, 250 * 2 ** this.failures);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this.launch();
    }, delay);
  }

  private clearTimers(): void {
    if (this.restartTimer) clearTimeout(this.restartTimer);
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    this.restartTimer = this.silenceTimer = null;
  }

  private emit(text: string, final: boolean): void {
    for (const l of this.listeners) l(text, final);
  }

  private setStatus(s: TranscriberStatus): void {
    if (s === this.status) return;
    this.status = s;
    for (const l of this.statusListeners) l(s);
  }
}

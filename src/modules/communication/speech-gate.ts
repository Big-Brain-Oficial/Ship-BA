// Módulo B · Coordina voz y micrófono para que la app no se escuche a sí misma.
// Funciones puras + un estado chico: se testea en Node sin navegador.

import { normalizeText, wordCount } from "./text.ts";

export interface GateOptions {
  /** Cuánto sigue cerrado el micrófono después de que terminó la voz (eco de la sala). */
  tailMs: number;
  /** Frases con menos palabras se ignoran. */
  minWords: number;
}

/**
 * 1 palabra alcanza ("¿Comiste?", "¿Mate?" son preguntas reales), pero se descartan
 * las frases hechas solo de muletillas o respuestas sueltas: eso es ruido, no una pregunta.
 */
export const DEFAULT_GATE: GateOptions = { tailMs: 600, minWords: 1 };

const FILLERS = new Set([
  "eh", "em", "mm", "mmm", "ah", "oh", "este", "bueno", "ok", "okay", "dale", "listo", "ya", "bien",
  "si", "no", "aja", "claro", "joya", "che", "a", "y", "o", "la", "el", "de", "que",
]);

/** ¿La frase es solo muletillas? (ya normalizada) */
export function isFillerOnly(key: string): boolean {
  const words = key.split(" ").filter(Boolean);
  return words.length === 0 || words.every((w) => FILLERS.has(w));
}

export type DropReason = "muted" | "speaking" | "tail" | "short" | "filler" | "echo" | "duplicate";

export class SpeechGate {
  private speaking = 0;
  private endedAt = -Infinity;
  private lastSpoken = "";
  private lastAccepted = { key: "", at: -Infinity };
  private muted = false;
  private muteListeners = new Set<(muted: boolean) => void>();

  constructor(
    private opts: GateOptions = DEFAULT_GATE,
    private now: () => number = () => Date.now(),
  ) {}

  /** La app empezó a hablar. Se puede anidar (urgencia encima de una respuesta). */
  begin(text: string): void {
    this.speaking++;
    this.lastSpoken = text;
  }

  /** La app terminó (o se canceló). Idempotente. */
  end(): void {
    if (this.speaking === 0) return;
    this.speaking--;
    if (this.speaking === 0) this.endedAt = this.now();
  }

  /**
   * Micrófono en pausa: lo que se oye no cuenta como pregunta.
   * Lo prende/apaga una tecla (M) o el core (por ejemplo, con un gesto de Juan).
   */
  setMuted(muted: boolean): void {
    if (muted === this.muted) return;
    this.muted = muted;
    for (const l of this.muteListeners) l(muted);
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  onMuteChange(l: (muted: boolean) => void): () => void {
    this.muteListeners.add(l);
    return () => this.muteListeners.delete(l);
  }

  isSpeaking(): boolean {
    return this.speaking > 0;
  }

  /** Mientras la app habla o está en la cola del eco, ni el texto parcial se muestra. */
  isClosed(): boolean {
    return this.muted || this.speaking > 0 || this.now() - this.endedAt < this.opts.tailMs;
  }

  /** Decide si una frase final se acepta como pregunta. null = se acepta. */
  check(text: string): DropReason | null {
    if (this.muted) return "muted";
    if (this.speaking > 0) return "speaking";
    const t = this.now();
    if (t - this.endedAt < this.opts.tailMs) return "tail";
    if (wordCount(text) < this.opts.minWords) return "short";
    const key = normalizeText(text);
    if (isFillerOnly(key)) return "filler";
    if (this.lastSpoken && isEcho(key, normalizeText(this.lastSpoken))) return "echo";
    // Chrome a veces entrega dos veces el mismo final al reiniciar.
    if (key === this.lastAccepted.key && t - this.lastAccepted.at < 3000) return "duplicate";
    this.lastAccepted = { key, at: t };
    return null;
  }
}

/**
 * ¿Lo transcripto es la propia voz de la app? Compara palabras: si casi todas las
 * palabras oídas estaban en lo último que se dijo, es eco.
 */
export function isEcho(heardKey: string, spokenKey: string): boolean {
  if (!heardKey || !spokenKey) return false;
  if (spokenKey.includes(heardKey)) return true;
  const spoken = new Set(spokenKey.split(" "));
  const heard = heardKey.split(" ");
  const hits = heard.filter((w) => spoken.has(w)).length;
  return heard.length >= 2 && hits / heard.length >= 0.75;
}

/** Instancia compartida por el sintetizador y el transcriptor del navegador. */
export const speechGate = new SpeechGate();

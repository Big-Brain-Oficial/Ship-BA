// Módulo B · Voz a texto. Dueño: Integrante 2.

import type { Transcriber } from "../../contracts/index.ts";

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

/**
 * Web Speech API (Chrome) en es-AR. ESQUELETO funcional.
 * TODO(Integrante 2):
 *  - [ ] Reiniciar cuando Chrome corta la sesión (onend) mientras la app escucha.
 *  - [ ] Pausar mientras la app habla, para no transcribir su propia voz.
 *  - [ ] Ignorar frases de menos de 2 palabras.
 */
export class WebSpeechTranscriber implements Transcriber {
  readonly kind = "webspeech" as const;
  private listeners = new Set<Listener>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private rec: any = null;
  private active = false;

  start(): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      console.warn("[communication] Web Speech no disponible: usar TextTranscriber");
      return;
    }
    this.rec = new Ctor();
    this.rec.lang = "es-AR";
    this.rec.continuous = true;
    this.rec.interimResults = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.rec.onresult = (ev: any) => {
      const r = ev.results[ev.results.length - 1];
      const text: string = r[0].transcript.trim();
      for (const l of this.listeners) l(text, Boolean(r.isFinal));
    };
    this.rec.onend = () => {
      if (this.active) this.rec?.start();
    };
    this.active = true;
    this.rec.start();
  }

  stop(): void {
    this.active = false;
    this.rec?.stop();
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

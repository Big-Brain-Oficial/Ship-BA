// CONTRATO CONGELADO. Productor: Módulo B (communication) y Módulo D (core arma el contexto).

export interface ConversationTurn {
  speaker: "partner" | "user";
  text: string;
  timestamp: number;
}

export interface UserProfile {
  name: string;
  /** Datos que el LLM puede usar. Nada médico inventado. */
  likes: string[];
  dislikes: string[];
  people: string[];
  speakingStyle: string;
  routine?: string;
}

export interface ConversationContext {
  /** Lo último que le dijeron a la persona (la pregunta). */
  transcript: string;
  /** Últimos turnos, el más viejo primero. Máximo 6. */
  turns: ConversationTurn[];
  profile: UserProfile;
  locale: "es-AR";
  /** Hora local legible, para que "¿comiste?" cambie de mañana a noche. */
  localTime: string;
  /** Textos ya rechazados con "otras", para no repetirlos. */
  rejected?: string[];
}

/** Módulo B: voz → texto. */
export interface Transcriber {
  readonly kind: "webspeech" | "text";
  start(): void;
  stop(): void;
  /** final=false para texto parcial (se muestra mientras hablan). */
  subscribe(listener: (text: string, final: boolean) => void): () => void;
}

/** Módulo B: texto → voz. */
export interface SpeechSynthesizer {
  readonly kind: "browser" | "elevenlabs";
  /** Resuelve cuando terminó de hablar. */
  speak(text: string, opts?: { urgent?: boolean }): Promise<void>;
  /** Opcional: generar audio por adelantado para que la confirmación hable al instante. */
  prefetch?(texts: string[]): void;
  cancel(): void;
}

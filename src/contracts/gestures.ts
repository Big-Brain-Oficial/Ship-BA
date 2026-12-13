// CONTRATO CONGELADO. Cambios solo con acuerdo de los 4 (ver docs/CONTRACTS.md).
// Productor: Módulo A (eye-tracking). Consumidor: Módulo D (core).

export type Gesture = "LEFT" | "RIGHT" | "UP" | "BLINK_LONG";

export const GESTURES: readonly Gesture[] = ["LEFT", "RIGHT", "UP", "BLINK_LONG"];

export type GestureSourceKind = "mediapipe" | "keyboard" | "mock";

/** Un gesto ya filtrado: sostenido el tiempo mínimo, sin duplicados. */
export interface GestureEvent {
  type: "GESTURE";
  gesture: Gesture;
  /** ms desde epoch (Date.now()). */
  timestamp: number;
  /** 0 a 1. Teclado y mocks emiten 1. */
  confidence: number;
  source: GestureSourceKind;
}

/** Estado del seguimiento. FACE_LOST durante una ejecución pausa la tarea. */
export interface TrackingEvent {
  type: "TRACKING";
  status: "FACE_FOUND" | "FACE_LOST";
  timestamp: number;
}

export type EyeTrackingEvent = GestureEvent | TrackingEvent;

/** Lo que el Módulo A le entrega al resto. Nada más. */
export interface GestureSource {
  readonly kind: GestureSourceKind;
  start(): Promise<void>;
  stop(): void;
  /** Devuelve la función para desuscribirse. */
  subscribe(listener: (event: EyeTrackingEvent) => void): () => void;
}

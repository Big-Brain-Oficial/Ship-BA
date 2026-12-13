// Módulo A · Fuente de gestos por teclado. Es una herramienta de desarrollo y el
// respaldo oculto de la demo. No se presenta al jurado como seguimiento ocular.
//   ← izquierda · → derecha · ↑ arriba · Espacio/Enter parpadeo largo · F cara perdida/encontrada

import type { EyeTrackingEvent, Gesture, GestureSource } from "../../contracts/index.ts";

const KEYMAP: Record<string, Gesture> = {
  ArrowLeft: "LEFT",
  ArrowRight: "RIGHT",
  ArrowUp: "UP",
  " ": "BLINK_LONG",
  Enter: "BLINK_LONG",
};

export class KeyboardGestureSource implements GestureSource {
  readonly kind = "keyboard" as const;
  private listeners = new Set<(e: EyeTrackingEvent) => void>();
  private faceLost = false;
  private readonly onKey = (ev: KeyboardEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
    if (ev.key === "f" || ev.key === "F") {
      this.faceLost = !this.faceLost;
      this.emit({ type: "TRACKING", status: this.faceLost ? "FACE_LOST" : "FACE_FOUND", timestamp: Date.now() });
      return;
    }
    const gesture = KEYMAP[ev.key];
    if (!gesture) return;
    ev.preventDefault();
    this.emit({ type: "GESTURE", gesture, timestamp: Date.now(), confidence: 1, source: "keyboard" });
  };

  async start(): Promise<void> {
    window.addEventListener("keydown", this.onKey);
  }
  stop(): void {
    window.removeEventListener("keydown", this.onKey);
  }
  subscribe(listener: (e: EyeTrackingEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  /** Usado también por los botones del panel de pruebas. */
  emit(e: EyeTrackingEvent): void {
    for (const l of this.listeners) l(e);
  }
}

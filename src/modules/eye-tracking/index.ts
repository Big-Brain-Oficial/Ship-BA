// Módulo A · API pública. El core solo importa desde acá.
import type { GestureSource } from "../../contracts/index.ts";
import { KeyboardGestureSource } from "./keyboard-source.ts";

export { KeyboardGestureSource } from "./keyboard-source.ts";
export { GestureDetector, DEFAULT_THRESHOLDS, type EyeFeatures, type Thresholds } from "./gesture-detector.ts";
export { computeThresholds } from "./calibration.ts";

/** MediaPipe se carga con import dinámico: si falla, la demo sigue con teclado. */
export async function createGestureSource(kind: "keyboard" | "mediapipe"): Promise<GestureSource> {
  if (kind === "mediapipe") {
    try {
      const { MediaPipeGestureSource } = await import("./mediapipe-source.ts");
      return new MediaPipeGestureSource();
    } catch (err) {
      console.warn("[eye-tracking] MediaPipe no disponible, uso teclado", err);
    }
  }
  return new KeyboardGestureSource();
}

// Módulo A · API pública. El core solo importa desde acá.
import type { GestureSource } from "../../contracts/index.ts";
import { KeyboardGestureSource } from "./keyboard-source.ts";

export type { GestureProgress, MediaPipeGestureSource } from "./mediapipe-source.ts";
export { KeyboardGestureSource } from "./keyboard-source.ts";
export { GestureDetector, DEFAULT_THRESHOLDS, type EyeFeatures, type Thresholds } from "./gesture-detector.ts";
export { computeThresholds } from "./calibration.ts";

/** Resuelve la fuente antes de que el Core registre y muestre el respaldo. */
export async function createGestureSource(kind: "keyboard" | "mediapipe"): Promise<GestureSource> {
  if (kind === "mediapipe") {
    try {
      const { MediaPipeGestureSource } = await import("./mediapipe-source.ts");
      const source = new MediaPipeGestureSource();
      await source.start();
      return source;
    } catch (err) {
      console.warn("[eye-tracking] MediaPipe no disponible, uso teclado", err);
    }
  }
  return new KeyboardGestureSource();
}

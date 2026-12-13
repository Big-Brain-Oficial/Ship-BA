import type { TrackingEvent } from "../../contracts/gestures.ts";

const STABLE_PRESENCE_MS = 500;

export class FacePresence {
  private stablePresent = true;
  private changeSinceMs: number | null = null;

  /** Recibe una muestra por cuadro con tiempo monotónico de la sesión. */
  update(present: boolean, nowMs: number): TrackingEvent["status"] | null {
    if (present === this.stablePresent) {
      this.changeSinceMs = null;
      return null;
    }

    this.changeSinceMs ??= nowMs;
    if (nowMs - this.changeSinceMs < STABLE_PRESENCE_MS) return null;

    this.stablePresent = present;
    this.changeSinceMs = null;
    return present ? "FACE_FOUND" : "FACE_LOST";
  }
}

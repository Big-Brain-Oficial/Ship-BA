// Módulo D · Anillo que se llena mientras se sostiene la mirada (A5 lo alimenta).
import { useEffect, useState } from "react";
import type { GestureSource } from "../contracts/index.ts";
import { NO_PROGRESS, parseProgressOverride, sameProgress, type GestureProgressValue } from "./gesture-progress.ts";

const ICON: Record<string, string> = { LEFT: "←", RIGHT: "→", UP: "↑", BLINK_LONG: "◉" };

/** Anillo SVG. Se posiciona con CSS (absoluto) dentro de su contenedor. */
export function GestureProgress({ gesture, value }: GestureProgressValue) {
  if (!gesture || value <= 0) return null;
  const r = 44;
  const c = 2 * Math.PI * r;
  const done = value >= 1;
  return (
    <div className={`gesture-progress g-${gesture} ${done ? "done" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <circle className="track" cx="50" cy="50" r={r} />
        <circle className="fill" cx="50" cy="50" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - value)} />
      </svg>
      <span>{ICON[gesture]}</span>
    </div>
  );
}

/**
 * Lee el progreso de la fuente de gestos en cada cuadro.
 * Contrato esperado (A5, Integrante 1): la fuente expone `progress()` → { gesture, value },
 * delegando en `GestureDetector.progress(performance.now())`. Si no lo expone, no hace nada.
 */
type WithProgress = { progress?: (now: number) => GestureProgressValue };

export function useGestureProgress(gestures: GestureSource): GestureProgressValue {
  const [p, setP] = useState<GestureProgressValue>(
    () => (typeof location !== "undefined" ? parseProgressOverride(location.search) : null) ?? NO_PROGRESS,
  );
  useEffect(() => {
    const src = gestures as unknown as WithProgress;
    if (typeof src.progress !== "function") return;
    let raf = 0;
    const tick = (): void => {
      const next = src.progress!(performance.now());
      setP((prev) => (sameProgress(prev, next) ? prev : next));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [gestures]);
  return p;
}

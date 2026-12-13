// Módulo D · Anillo que se llena mientras se sostiene la mirada (A5 lo alimenta).
import { useEffect, useRef, useState } from "react";
import { useRingMotion } from "./motion.ts";
import type { GestureSource } from "../contracts/index.ts";
import { NO_PROGRESS, parseProgressOverride, sameProgress, type GestureProgressValue } from "./gesture-progress.ts";

/**
 * Borde que se completa DENTRO de su contenedor (tarjeta, indicación o "↑ otras"),
 * nunca afuera. pathLength=100 hace que el trazo valga lo mismo en cualquier tamaño.
 */
export function GestureProgress({ gesture, value }: GestureProgressValue) {
  const ref = useRef<SVGSVGElement>(null);
  const v = Math.min(1, value);
  useRingMotion(ref, gesture && value > 0 ? gesture : null, v >= 1);
  if (!gesture || value <= 0) return null;
  return (
    <svg ref={ref} className={`gesture-progress g-${gesture} ${v >= 1 ? "done" : ""}`} aria-hidden="true" preserveAspectRatio="none">
      <rect className="gp-track" pathLength={100} />
      <rect className="gp-fill" pathLength={100} strokeDasharray="100 100" strokeDashoffset={100 * (1 - v)} />
    </svg>
  );
}

/**
 * Lee el progreso de la fuente de gestos en cada cuadro.
 * Contrato esperado (A5, Integrante 1): la fuente expone `progress()` → { gesture, value },
 * delegando en `GestureDetector.progress(performance.now())`. Si no lo expone, no hace nada.
 */
type WithProgress = { progress?: (now: number) => GestureProgressValue };

export function useGestureProgress(gestures: GestureSource): GestureProgressValue {
  const [override] = useState(() => (typeof location !== "undefined" ? parseProgressOverride(location.search) : null));
  const [p, setP] = useState<GestureProgressValue>(override ?? NO_PROGRESS);
  useEffect(() => {
    if (override) return; // ?progress=… fija el valor para probar el diseño: no se lee la cámara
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
  }, [gestures, override]);
  return p;
}

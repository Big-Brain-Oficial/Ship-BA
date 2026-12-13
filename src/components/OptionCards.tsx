import { useRef } from "react";
import type { IntentOption } from "../contracts/index.ts";
import { useCardsEnter } from "./motion.ts";
import { GestureProgress } from "./GestureProgress.tsx";
import type { GestureProgressValue } from "./gesture-progress.ts";

interface Props {
  options: IntentOption[];
  highlightedId: string | null;
  confirming: boolean;
  loading: boolean;
  onPick: (id: string) => void;
  /** Texto mientras carga ("Pensando…" o "Buscando otras…"). */
  loadingLabel?: string;
  /** Progreso del gesto en curso y sobre qué opción va (ver ringTarget). */
  progress?: GestureProgressValue;
  ringSide?: "left" | "right" | null;
}

const SIDES = ["left", "right"] as const;

/**
 * Dos opciones enormes. La dirección se lee por posición: la izquierda pegada a la izquierda,
 * la derecha pegada a la derecha. Clic = confirmación del cuidador.
 */
export function OptionCards({ options, highlightedId, confirming, loading, onPick, progress, ringSide = null, loadingLabel = "Pensando…" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  // Entran cuando cambia la tanda visible (no al resaltar ni al confirmar).
  useCardsEnter(ref, loading ? "loading" : options.map((o) => o.id).join("|"));
  if (loading) {
    return (
      <div ref={ref} className="cards loading" aria-busy="true">
        {SIDES.map((side) => (
          <div key={side} className={`card side-${side} skeleton`}>
            <span className="label">{loadingLabel}</span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div ref={ref} className={`cards ${confirming ? "confirming" : ""} ${highlightedId ? "has-active" : ""}`}>
      {SIDES.map((side, i) => {
        const o = options[i];
        if (!o) return <div key={side} className={`card side-${side} empty`} />;
        const active = o.id === highlightedId;
        return (
          <button
            key={o.id}
            className={`card side-${side} ${active ? "active" : ""} ${o.urgent ? "urgent" : ""} kind-${o.kind}`}
            onClick={() => onPick(o.id)}
          >
            <span className="arrow" aria-hidden="true">
              {side === "left" ? "←" : "→"}
            </span>
            <span className="label">{o.label}</span>
            {o.kind === "DESKTOP_ACTION" && <span className="tag">Acción en la compu</span>}
            {active && confirming && <span className="confirm-hint">Parpadeo largo para {o.kind === "SPEAK" ? "decirlo" : "hacerlo"}</span>}
            {progress && ringSide === side && <GestureProgress {...progress} />}
          </button>
        );
      })}
    </div>
  );
}

import type { IntentOption } from "../contracts/index.ts";
import { GestureProgress } from "./GestureProgress.tsx";
import type { GestureProgressValue } from "./gesture-progress.ts";

interface Props {
  options: IntentOption[];
  highlightedId: string | null;
  confirming: boolean;
  loading: boolean;
  onPick: (id: string) => void;
  /** Anillo del gesto en curso y sobre qué tarjeta va (ver ringTarget). */
  progress?: GestureProgressValue;
  ringSide?: "left" | "right" | null;
}

/** Dos tarjetas enormes: izquierda y derecha. Clic = confirmación del cuidador. */
export function OptionCards({ options, highlightedId, confirming, loading, onPick, progress, ringSide = null }: Props) {
  if (loading) {
    return (
      <div className="cards">
        <div className="card skeleton">←</div>
        <div className="card skeleton">→</div>
      </div>
    );
  }
  const [left, right] = options;
  return (
    <div className="cards">
      {[left, right].map((o, i) =>
        o ? (
          <button
            key={o.id}
            className={`card ${o.id === highlightedId ? "active" : ""} ${o.urgent ? "urgent" : ""} kind-${o.kind}`}
            onClick={() => onPick(o.id)}
          >
            <span className="arrow">{i === 0 ? "←" : "→"}</span>
            <span className="label">{o.label}</span>
            {o.kind === "DESKTOP_ACTION" && <span className="tag">acción</span>}
            {progress && ringSide === (i === 0 ? "left" : "right") && <GestureProgress {...progress} />}
            {o.id === highlightedId && confirming && (
              <span className="confirm-hint">Parpadeo largo para {o.kind === "SPEAK" ? "decirlo" : "hacerlo"}</span>
            )}
          </button>
        ) : (
          <div key={i} className="card empty" />
        ),
      )}
    </div>
  );
}

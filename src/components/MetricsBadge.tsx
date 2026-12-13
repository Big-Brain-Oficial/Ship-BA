// Módulo D · Métricas chicas en una esquina (D6). Se leen en cada render de App:
// el orquestador las actualiza justo antes de cambiar de fase, así que siempre están al día.
import type { Metrics } from "../modules/core/index.ts";

export function MetricsBadge({ metrics }: { metrics: Metrics }) {
  const ms = metrics.lastSuggestMs;
  const wpm = metrics.lastWpm;
  return (
    <aside className="metrics" aria-label="Métricas">
      <span>
        pregunta → opciones <b>{ms === null ? "—" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`}</b>
      </span>
      <span>
        <b>{wpm ?? "—"}</b> palabras/min
      </span>
    </aside>
  );
}

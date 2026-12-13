// Módulo D · Métricas chicas en la barra superior (D6). Se leen en cada render de App:
// el orquestador las actualiza justo antes de cambiar de fase, así que siempre están al día.
// Sin datos todavía no se muestra nada (nada de guiones sueltos).
import type { Metrics } from "../modules/core/index.ts";

export function MetricsBadge({ metrics }: { metrics: Metrics }) {
  const ms = metrics.lastSuggestMs;
  const wpm = metrics.lastWpm;
  if (ms === null && wpm === null) return null;
  return (
    <p className="metrics" aria-label="Métricas">
      {ms !== null && (
        <span>
          Respuestas en <b>{ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`}</b>
        </span>
      )}
      {wpm !== null && (
        <span>
          <b>{wpm}</b> palabras por minuto
        </span>
      )}
    </p>
  );
}

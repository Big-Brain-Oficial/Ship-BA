import type { AppPhase, ExecutionEvent } from "../contracts/index.ts";

type Decision = ExecutionEvent["decision"] | null;

/** Progreso de una acción en la compu, con la decisión de Jev a la vista. */
/** hideMock (modo demo): una decisión simulada no se muestra; nunca se presenta como si fuera Jev. */
export function ExecutionPanel({ label, event, phase, decision, hideMock = false }: { label: string; event: ExecutionEvent | null; phase: AppPhase; decision: Decision; hideMock?: boolean }) {
  const status = event?.status ?? "QUEUED";
  const pct = Math.round((event?.progress ?? 0.05) * 100);
  return (
    <section className={`execution status-${status}`}>
      <p className="eyebrow">Haciendo en la compu</p>
      <h2>{label}</h2>
      <div className="bar">
        <div style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
      <p className="step">{event?.message ?? "Preparando…"}</p>
      {decision && !(hideMock && decision.provider === "mock") && (
        <p className="decision">
          {decision.provider === "jev" ? "Jev" : "Decisión (mock)"}: {decision.question} → {decision.answer} · confianza{" "}
          {Math.round(decision.confidence * 100)}%
        </p>
      )}
      {status === "PAUSED" && <p className="paused">Pausado. Parpadeo largo para seguir · ↑ para cancelar</p>}
      {phase === "Executing" && status !== "PAUSED" && <small>↑ para cancelar</small>}
      {status === "SUCCEEDED" && <p className="ok">Listo</p>}
      {status === "FAILED" && <p className="fail">{event?.error?.message}</p>}
      {status === "CANCELLED" && <p className="muted">Cancelado</p>}
    </section>
  );
}

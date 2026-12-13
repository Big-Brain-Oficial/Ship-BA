// Módulo D · Pantalla principal. Dueño: Integrante 4.
import { useEffect, useState } from "react";
import type { Runtime } from "../modules/core/runtime.ts";
import { visibleOptions } from "../modules/core/index.ts";
import { config } from "../config/index.ts";
import { useCoreState } from "./useCoreState.ts";
import { OptionCards } from "./OptionCards.tsx";
import { QuickHelpBar } from "./QuickHelpBar.tsx";
import { ExecutionPanel } from "./ExecutionPanel.tsx";
import { HarnessPanel } from "./HarnessPanel.tsx";
import { CameraPreview } from "./CameraPreview.tsx";
import { DEMO } from "./demo-mode.ts";
import { MetricsBadge } from "./MetricsBadge.tsx";
// TODO Integrante 1 (feat/eye-tracking): descomentar cuando exista CalibrationScreen.tsx.
// import { CalibrationScreen } from "./CalibrationScreen.tsx";

const PHASE_LABEL: Record<string, string> = {
  Listening: "Escuchando",
  Generating: "Pensando",
  Selecting: "Elegí con la mirada",
  Confirming: "Parpadeo largo para confirmar",
  Speaking: "Hablando",
  Executing: "Haciendo",
  Completed: "Listo",
  Cancelled: "Cancelado",
  Error: "Algo falló",
};

const MENU_TITLE: Record<string, string> = {
  answers: "Te preguntaron",
  quick_help: "Ayuda rápida",
  frequent: "Frases rápidas",
  actions: "¿Qué hacemos en la compu?",
};

export function App({ runtime }: { runtime: Runtime }) {
  const s = useCoreState(runtime.orch);
  // En modo demo (?demo) el panel arranca oculto; H sigue andando como salida de emergencia del equipo.
  const [harness, setHarness] = useState(config.showHarness && !DEMO);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      if (e.key === "h" || e.key === "H") setHarness((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const opts = visibleOptions(s, config.pageSize);
  const pages = Math.ceil(s.options.length / config.pageSize);
  const spoken = s.confirmed?.option.kind === "SPEAK" ? s.confirmed.option.payload.text : "";

  return (
    <div className={`app phase-${s.phase} ${harness ? "with-harness" : ""} ${DEMO ? "demo" : ""}`}>
      {/* Calibración (Integrante 1): capa a pantalla completa encima de todo, antes de <main>.
          <CalibrationScreen />  (props según lo que defina feat/eye-tracking) */}
      <main className="stage">
        <header className="topbar">
          <span className={`pill pill-${s.phase}`}>{PHASE_LABEL[s.phase]}</span>
          {s.faceLost && <span className="pill pill-warn">No te veo</span>}
          <CameraPreview gestures={runtime.gestures} />
        </header>

        {s.phase === "Listening" && (
          <section className="home">
            <div className="listening">
              <div className="pulse" />
              <p className="partial">{s.partialTranscript || "Escuchando la conversación…"}</p>
            </div>
            <div className="hint hint-up">↑ Ayuda rápida</div>
            <div className="hint hint-left">← Hacer algo en la compu</div>
            <div className="hint hint-right">Frases rápidas →</div>
          </section>
        )}

        {(s.phase === "Generating" || s.phase === "Selecting" || s.phase === "Confirming") && (
          <section className="choose">
            <h2 className="question">
              <small>{MENU_TITLE[s.menu ?? "answers"]}</small>
              {s.menu === "answers" && <span>“{s.transcript}”</span>}
            </h2>
            <div className="more">
              ↑ {s.phase === "Confirming" ? "volver" : pages > s.page + 1 || s.menu === "answers" ? "otras" : "salir"}
            </div>
            <OptionCards
              loading={s.phase === "Generating"}
              options={opts}
              highlightedId={s.highlighted !== null ? s.options[s.highlighted]?.id ?? null : null}
              confirming={s.phase === "Confirming"}
              onPick={(id) => runtime.orch.dispatch({ type: "PICK", optionId: id, by: "CLICK" })}
            />
          </section>
        )}

        {s.phase === "Speaking" && (
          <section className="speaking">
            <div className="wave">
              <i /><i /><i /><i /><i />
            </div>
            <p className="said">{spoken}</p>
            <small>↑ para callar</small>
          </section>
        )}

        {(s.phase === "Executing" || (s.execution && ["Completed", "Cancelled", "Error"].includes(s.phase) && s.confirmed?.option.kind === "DESKTOP_ACTION")) && (
          <ExecutionPanel label={s.confirmed?.option.label ?? ""} event={s.execution} phase={s.phase} decision={s.decision} />
        )}

        {s.phase === "Completed" && s.confirmed?.option.kind === "SPEAK" && <section className="done">✓ Dicho</section>}
        {s.phase === "Cancelled" && !s.execution && <section className="done muted">Cancelado</section>}
        {s.phase === "Error" && !s.execution && <section className="done error">{s.error}</section>}

        <QuickHelpBar onPick={(id) => runtime.orch.dispatch({ type: "PICK", optionId: id, by: "CLICK" })} />
      </main>

      {/* Métricas: en modo demo, o cuando el panel (que ya las muestra) está oculto. */}
      {(DEMO || !harness) && <MetricsBadge metrics={runtime.orch.metrics} />}
      {harness && <HarnessPanel runtime={runtime} state={s} onClose={() => setHarness(false)} />}
    </div>
  );
}

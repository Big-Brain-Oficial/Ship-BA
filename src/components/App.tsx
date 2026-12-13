// Módulo D · Pantalla principal. Dueño: Integrante 4.
import { useCallback, useEffect, useState } from "react";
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
import { GestureProgress, useGestureProgress } from "./GestureProgress.tsx";
import { ringTarget } from "./gesture-progress.ts";
import { CalibrationScreen } from "./CalibrationScreen.tsx";
import { SplashScreen } from "./SplashScreen.tsx";
import type { MediaPipeGestureSource } from "../modules/eye-tracking/mediapipe-source.ts";
import type { Thresholds } from "../modules/eye-tracking/index.ts";

/** Lo que calibra la pantalla: solo la cámara da señales por cuadro (el teclado no). */
type CalibratableSource = Pick<MediaPipeGestureSource, "onFeatures"> & { setThresholds?: (t: Thresholds) => void };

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

  // Escucha en pausa (parpadeo largo en Escuchando, o la tecla de respaldo del módulo B).
  const [paused, setPaused] = useState(() => runtime.listening?.isMuted() ?? false);
  useEffect(() => runtime.listening?.onMuteChange(setPaused), [runtime]);

  const [calibrating, setCalibrating] = useState(false);
  const calibratable = "onFeatures" in runtime.gestures ? (runtime.gestures as unknown as CalibratableSource) : null;

  // Portada del pitch: solo en modo demo, al cargar.
  const [splash, setSplash] = useState(DEMO);
  const closeSplash = useCallback(() => setSplash(false), []);

  // Mientras se calibra o se ve la portada, los gestos no mueven la máquina de estados.
  useEffect(() => {
    runtime.orch.ignoreGestures = calibrating || splash;
    return () => {
      runtime.orch.ignoreGestures = false;
    };
  }, [runtime, calibrating, splash]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      if (e.key === "h" || e.key === "H") setHarness((v) => !v);
      if ((e.key === "c" || e.key === "C") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (calibratable) setCalibrating(true);
        else console.warn("[calibración] hace falta la cámara: VITE_GESTURE_SOURCE=mediapipe");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [calibratable]);

  const progress = useGestureProgress(runtime.gestures);
  const opts = visibleOptions(s, config.pageSize);
  const highlightedSide = s.highlighted === null ? null : s.highlighted % config.pageSize === 0 ? "left" : "right";
  const ring = ringTarget(progress, s.phase, highlightedSide);
  const ringOn = (t: "left" | "right" | "up") => (ring === t ? <GestureProgress {...progress} /> : null);
  const urgentSpeech = s.phase === "Speaking" && Boolean(s.confirmed?.option.urgent);
  const pages = Math.ceil(s.options.length / config.pageSize);
  const spoken = s.confirmed?.option.kind === "SPEAK" ? s.confirmed.option.payload.text : "";

  return (
    <div className={`app phase-${s.phase} menu-${s.menu ?? "none"} ${urgentSpeech ? "urgent-speech" : ""} ${harness ? "with-harness" : ""} ${DEMO ? "demo" : ""}`}>
      {splash && <SplashScreen gestures={runtime.gestures} onDismiss={closeSplash} />}
      {/* Calibración (tecla C): capa a pantalla completa encima de todo. */}
      {calibrating && calibratable && (
        <CalibrationScreen
          source={calibratable}
          onDone={(t) => {
            // Sin setThresholds en la fuente, los umbrales guardados se toman al recargar.
            calibratable.setThresholds?.(t);
            setCalibrating(false);
          }}
          onCancel={() => setCalibrating(false)}
        />
      )}
      <main className="stage">
        <header className="topbar">
          {s.phase === "Listening" && paused ? (
            <span className="pill pill-paused">Escucha en pausa</span>
          ) : (
            <span className={`pill pill-${s.phase}`}>{PHASE_LABEL[s.phase]}</span>
          )}
          {s.phase !== "Listening" && paused && <span className="pill pill-paused">Escucha en pausa</span>}
          {s.faceLost && <span className="pill pill-warn">No te veo</span>}
          <CameraPreview gestures={runtime.gestures} />
        </header>

        {s.phase === "Listening" && (
          <section className="home">
            {paused ? (
              <div className="listening paused">
                <div className="pulse" />
                <p className="partial">No estoy escuchando</p>
                <p className="resume-hint">Parpadeo largo para volver a escuchar</p>
              </div>
            ) : (
              <div className="listening">
                <div className="pulse" />
                <p className="partial">{s.partialTranscript || "Escuchando la conversación…"}</p>
              </div>
            )}
            <div className="hint hint-up">↑ Ayuda rápida{ringOn("up")}</div>
            <div className="hint hint-left">← Hacer algo en la compu{ringOn("left")}</div>
            <div className="hint hint-right">Frases rápidas →{ringOn("right")}</div>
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
              {ringOn("up")}
            </div>
            <OptionCards
              loading={s.phase === "Generating"}
              options={opts}
              highlightedId={s.highlighted !== null ? s.options[s.highlighted]?.id ?? null : null}
              confirming={s.phase === "Confirming"}
              onPick={(id) => runtime.orch.dispatch({ type: "PICK", optionId: id, by: "CLICK" })}
              progress={progress}
              ringSide={ring === "left" || ring === "right" ? ring : null}
            />
          </section>
        )}

        {s.phase === "Speaking" && (
          <section className={`speaking ${urgentSpeech ? "urgent" : ""}`}>
            {urgentSpeech && <p className="urgent-tag">Aviso urgente</p>}
            <div className="wave">
              <i /><i /><i /><i /><i />
            </div>
            <p className="said">{spoken}</p>
            <small>↑ para callar</small>
          </section>
        )}

        {(s.phase === "Executing" || (s.execution && ["Completed", "Cancelled", "Error"].includes(s.phase) && s.confirmed?.option.kind === "DESKTOP_ACTION")) && (
          <ExecutionPanel label={s.confirmed?.option.label ?? ""} event={s.execution} phase={s.phase} decision={s.decision} hideMock={DEMO} />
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

// Módulo D · Pantalla principal. Dueño: Integrante 4.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Runtime } from "../modules/core/runtime.ts";
import { visibleOptions, type AppMode } from "../modules/core/index.ts";
import { HELP_CALL_TEXT } from "../modules/core/state-machine.ts";
import { gestureHint } from "./gesture-hints.ts";
import { config } from "../config/index.ts";
import { useCoreState } from "./useCoreState.ts";
import { OptionCards } from "./OptionCards.tsx";
import { ExecutionPanel } from "./ExecutionPanel.tsx";
import { HarnessPanel } from "./HarnessPanel.tsx";
import { CameraPreview } from "./CameraPreview.tsx";
import { DEMO } from "./demo-mode.ts";
import { MetricsBadge } from "./MetricsBadge.tsx";
import { GestureProgress, useGestureProgress } from "./GestureProgress.tsx";
import { ringTarget } from "./gesture-progress.ts";
import { CalibrationScreen } from "./CalibrationScreen.tsx";
import { SplashScreen } from "./SplashScreen.tsx";
import { useCardsEnter, useSceneEnter, type EnterFrom } from "./motion.ts";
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
  quick_help: "Ayuda urgente",
  frequent: "Frases rápidas",
  actions: "¿Qué hacemos en la compu?",
};

export function App({ runtime }: { runtime: Runtime }) {
  const s = useCoreState(runtime.orch);
  // En modo demo (?demo) el panel arranca oculto; H sigue andando como salida de emergencia del equipo.
  const [harness, setHarness] = useState(config.showHarness && !DEMO);

  // Escucha en pausa (tecla M, o parpadeo largo si VITE_BLINK_PAUSE=true).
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
  const urgentSpeech = s.phase === "Speaking" && (s.confirmed ? Boolean(s.confirmed.option.urgent) : true);
  const pages = Math.ceil(s.options.length / config.pageSize);
  // Ayuda dicha con ↑ (solo diálogo): se habla sin ConfirmedIntent de una opción.
  const spoken = s.confirmed?.option.kind === "SPEAK" ? s.confirmed.option.payload.text : s.phase === "Speaking" ? HELP_CALL_TEXT : "";

  const choosing = s.phase === "Generating" || s.phase === "Selecting" || s.phase === "Confirming";
  const showExecution =
    s.phase === "Executing" || (s.execution !== null && ["Completed", "Cancelled", "Error"].includes(s.phase) && s.confirmed?.option.kind === "DESKTOP_ACTION");
  const pick = (id: string): void => runtime.orch.dispatch({ type: "PICK", optionId: id, by: "CLICK" });
  const go = (mode: AppMode): void => runtime.orch.dispatch({ type: "GO", mode });

  // Cambio de pantalla: elegir y confirmar son la misma pantalla (las tarjetas animan aparte).
  const stageRef = useRef<HTMLElement>(null);
  const scene = choosing ? `choose|${s.menu}|${s.transcript}` : `${s.phase}|${s.mode}`;
  const prevMode = useRef(s.mode);
  const enterFrom: EnterFrom =
    s.mode === prevMode.current ? "below" : s.mode === "conversation" ? "left" : s.mode === "computer" ? "right" : prevMode.current === "conversation" ? "right" : "left";
  useEffect(() => {
    prevMode.current = s.mode;
  }, [s.mode]);
  useSceneEnter(stageRef, scene, enterFrom);
  const modulesRef = useRef<HTMLDivElement>(null);
  useCardsEnter(modulesRef, s.phase === "Listening" && s.mode === "home" ? "home" : "");
  const atHome = s.phase === "Listening" && s.mode === "home";
  // ↑ abre la ayuda urgente desde Escuchando (inicio o Módulo 1). En otras fases ↑ vuelve o cancela.
  const upIsHelp = s.phase === "Listening";
  const helpOpen = s.menu === "quick_help" && (s.phase === "Selecting" || s.phase === "Confirming");
  const openHelp = (): void => runtime.orch.dispatch({ type: "OPEN_MENU", menu: "quick_help" });
  const lastPage = pages <= s.page + 1;

  // Dos zonas fijas que nunca se pisan: barra superior (con el recordatorio de ayuda urgente) y escenario.
  // Splash, calibración y el cajón de desarrollo (H) se superponen sin mover el layout.
  return (
    <div className={`app phase-${s.phase} mode-${s.mode} menu-${s.menu ?? "none"} ${urgentSpeech ? "urgent-speech" : ""} ${harness ? "with-harness" : ""} ${DEMO ? "demo" : ""}`}>
      <header className="topbar">
        <div className="status" role="status">
          <span className="status-dot" aria-hidden="true" />
          <span className="status-label">{atHome ? "Inicio" : s.phase === "Listening" ? "Conversar" : PHASE_LABEL[s.phase]}</span>
          {s.faceLost && <span className="status-face">No te veo</span>}
        </div>
        {/* Escucha: grande y claro. M la alterna (la maneja el transcriptor); el parpadeo largo, según config. */}
        {runtime.listening && (
          <div className={`mic ${paused ? "off" : "on"}`} role="status" aria-live="polite">
            <span className="mic-dot" aria-hidden="true" />
            <span className="mic-label">{paused ? "Micrófono en pausa" : "Escuchando"}</span>
          </div>
        )}
        {!helpOpen && (
          <button className={`urgent-hint ${upIsHelp ? "" : "dim"}`} onClick={openHelp} aria-label="Ayuda urgente">
            <span className="dir">↑</span> Ayuda urgente
            {upIsHelp && ringOn("up")}
          </button>
        )}
        {(DEMO || !harness) && <MetricsBadge metrics={runtime.orch.metrics} />}
        <CameraPreview gestures={runtime.gestures} />
      </header>

      <main className="stage" ref={stageRef}>
        {atHome && (
          <section className="start">
            <h1 className="start-title">¿Qué querés hacer?</h1>
            <div className="modules" ref={modulesRef}>
              <button className="card module side-left" onClick={() => go("conversation")}>
                <span className="arrow" aria-hidden="true">←</span>
                <span className="module-num">Módulo 1</span>
                <span className="label">Conversar</span>
                <span className="tag">Respondo lo que me preguntan</span>
                {ringOn("left")}
              </button>
              <button className="card module side-right" onClick={() => go("computer")}>
                <span className="arrow" aria-hidden="true">→</span>
                <span className="module-num">Módulo 2</span>
                <span className="label">Usar mi compu</span>
                <span className="tag">Música, videos y más</span>
                {ringOn("right")}
              </button>
            </div>
          </section>
        )}

        {s.phase === "Listening" && s.mode === "conversation" && (
          <section className="home">
            <div className="hint hint-left">
              {!config.soloDialog && (
                <>
                  <span className="dir">←</span> Volver al inicio{ringOn("left")}
                </>
              )}
            </div>
            <div className="listening">
              <p className="partial">{paused ? "No estoy escuchando" : s.partialTranscript || "Escuchando la conversación…"}</p>
              {paused && <p className="aside">Parpadeo largo para volver a escuchar</p>}
            </div>
            <div className="hint hint-right">
              {!config.soloDialog && (
                <>
                  Frases rápidas <span className="dir">→</span>{ringOn("right")}
                </>
              )}
            </div>
          </section>
        )}

        {choosing && (
          <section className="choose">
            <div className="choose-head">
              <h2 className="question">
                <small>{MENU_TITLE[s.menu ?? "answers"]}</small>
                {s.menu === "answers" && s.transcript && <span>“{s.transcript}”</span>}
              </h2>
              <div className="more">
                <span className="dir">↑</span>{" "}
                {config.soloDialog && s.phase === "Confirming" ? "atrás" : !lastPage || s.menu === "answers" ? "otras" : s.mode === "computer" ? "volver al inicio" : "volver a escuchar"}
                {ringOn("up")}
              </div>
            </div>
            <OptionCards
              loading={s.phase === "Generating"}
              loadingLabel={s.menu === "answers" && s.rejected.length > 0 ? "Buscando otras…" : "Pensando…"}
              options={opts}
              highlightedId={s.highlighted !== null ? s.options[s.highlighted]?.id ?? null : null}
              confirming={s.phase === "Confirming"}
              onPick={pick}
              progress={progress}
              ringSide={ring === "left" || ring === "right" ? ring : null}
            />
          </section>
        )}

        {s.phase === "Speaking" && (
          <section className={`speaking ${urgentSpeech ? "urgent" : ""}`}>
            <p className="eyebrow">{urgentSpeech ? "Aviso urgente" : "Diciendo"}</p>
            <p className="said">{spoken}</p>
            <p className="aside">
              <span className="dir">↑</span> para callar
            </p>
          </section>
        )}

        {showExecution && (
          <ExecutionPanel label={s.confirmed?.option.label ?? ""} event={s.execution} phase={s.phase} decision={s.decision} hideMock={DEMO} />
        )}

        {s.phase === "Completed" && s.confirmed?.option.kind === "SPEAK" && (
          <section className="done">
            <p className="eyebrow">Dicho</p>
            <p className="done-text">{spoken}</p>
          </section>
        )}
        {s.phase === "Cancelled" && !s.execution && (
          <section className="done muted">
            <p className="done-text">Cancelado</p>
          </section>
        )}
        {s.phase === "Error" && !s.execution && (
          <section className="done error">
            <p className="eyebrow">Algo falló</p>
            <p className="done-text">{s.error}</p>
          </section>
        )}
      </main>

      {config.soloDialog && <p className="gesture-line">{gestureHint(s.phase, { blinkPause: config.blinkPause })}</p>}

      {harness && <HarnessPanel runtime={runtime} state={s} onClose={() => setHarness(false)} />}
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
    </div>
  );
}

// Módulo A · Dueño: Integrante 1. Pantalla de calibración a pantalla completa.
// Todo se guía con la vista (texto gigante, 3-2-1 y colores). El pitido es un extra.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Thresholds } from "../modules/eye-tracking/gesture-detector.ts";
import type { MediaPipeGestureSource } from "../modules/eye-tracking/mediapipe-source.ts";
import {
  BROW_TRIAL_STEPS,
  GESTURE_LABEL,
  buildSteps,
  createSampler,
  emptySamples,
  finishCalibration,
  loadUpSource,
  mergeSamples,
  saveThresholds,
  saveUpSource,
  stepAt,
  stepsForRetry,
  type CalibFeatures,
  type CalibrationResult,
  type CalibrationSamples,
  type CalibrationStep,
  type GestureKey,
  type StepState,
  type UpSource,
} from "../modules/eye-tracking/calibration.ts";
import { CalibrationFeatureBars } from "./CalibrationFeatureBars.tsx";

/** Solo hace falta poder escuchar las señales por cuadro. */
type FeatureFeed = Pick<MediaPipeGestureSource, "onFeatures">;

interface Props {
  source: FeatureFeed;
  /** Se llama con los umbrales ya guardados al tocar "Listo". */
  onDone: (t: Thresholds) => void;
  onCancel?: () => void;
}

// ---------- Pitido (extra) ----------
// El navegador solo deja sonar audio creado durante un gesto: se crea al apretar C (la tecla que abre la calibración).
let audio: AudioContext | null = null;

export function unlockCalibrationAudio(): void {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
  } catch {
    /* sin audio: queda lo visual */
  }
}

if (typeof window !== "undefined") {
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "c" || e.key === "C") unlockCalibrationAudio();
    },
    { capture: true },
  );
}

function beep(freq: number, ms: number): void {
  if (!audio || audio.state !== "running") return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.frequency.value = freq;
  gain.gain.value = 0.5;
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + ms / 1000);
}

// ---------- Pantalla ----------

interface Run {
  steps: CalibrationStep[];
  base: CalibrationSamples;
  upSource: UpSource;
  /** Prueba de cejas: si falla, no se pisa lo anterior. */
  browTrial: boolean;
}

interface Shown {
  res: CalibrationResult;
  samples: CalibrationSamples;
  upSource: UpSource;
  notice?: string;
}

const TARGET_POS: Record<CalibrationStep["target"], CSSProperties> = {
  center: { left: "50%", top: "62%" },
  left: { left: "7%", top: "62%" },
  right: { left: "93%", top: "62%" },
  up: { left: "50%", top: "9%" },
};

const SQUARE_COLOR: Record<StepState["phase"], string> = {
  countdown: "var(--surface-2)",
  active: "var(--accent)",
  done: "var(--text)",
};

export function CalibrationScreen({ source, onDone, onCancel }: Props) {
  const [run, setRun] = useState<Run | null>(() => {
    const up = loadUpSource();
    return { steps: buildSteps(up), base: emptySamples(), upSource: up, browTrial: false };
  });
  const [shown, setShown] = useState<Shown | null>(null);
  const [state, setState] = useState<StepState | null>(null);
  const [faceOk, setFaceOk] = useState(true);
  const [hasBrow, setHasBrow] = useState(false);
  const latest = useRef<CalibFeatures | null>(null);
  const prevShown = useRef<Shown | null>(null);

  // Señal de cejas disponible (la manda la fuente si expone browInnerUp).
  useEffect(
    () =>
      source.onFeatures((f) => {
        latest.current = f;
        if (typeof (f as CalibFeatures).brow === "number") setHasBrow(true);
      }),
    [source],
  );

  useEffect(() => {
    if (!run) return;
    setShown(null);
    const sampler = createSampler(run.steps);
    const t0 = performance.now();
    let last = "";
    let raf = 0;

    const unsubscribe = source.onFeatures((f) => {
      sampler.add(f as CalibFeatures, performance.now() - t0);
    });

    const tick = (): void => {
      const st = stepAt(performance.now() - t0, run.steps);
      const mark = `${st.index}:${st.phase}`;
      if (mark !== last && !st.finished) {
        last = mark;
        if (st.phase === "active") beep(660, 200);
        if (st.phase === "done" && st.step.bucket === "blink") beep(990, 350); // "abrí"
      }
      setState(st);
      setFaceOk(latest.current?.facePresent ?? false);
      if (st.finished) {
        const samples = mergeSamples(run.base, sampler.samples());
        const res = finishCalibration(samples, run.upSource);
        const prev = prevShown.current;
        if (run.browTrial && res.retry.includes("up") && prev) {
          // Las cejas tampoco alcanzaron: se queda lo anterior.
          setShown({ ...prev, notice: "Subir las cejas tampoco se distinguió. Queda arriba con el valor de fábrica." });
        } else {
          if (res.ok) {
            saveThresholds(res.thresholds);
            saveUpSource(run.upSource);
          }
          const next = { res, samples, upSource: run.upSource };
          prevShown.current = next;
          setShown(next);
        }
        setRun(null);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
    };
  }, [source, run]);

  const startAll = (): void => {
    const up = shown?.upSource ?? loadUpSource();
    setRun({ steps: buildSteps(up), base: emptySamples(), upSource: up, browTrial: false });
  };
  const retryOne = (g: GestureKey): void => {
    if (!shown) return;
    setRun({ steps: stepsForRetry(g, shown.upSource), base: shown.samples, upSource: shown.upSource, browTrial: false });
  };
  const tryBrow = (): void => {
    if (!shown) return;
    setRun({ steps: [...BROW_TRIAL_STEPS], base: shown.samples, upSource: "brow", browTrial: true });
  };

  return (
    <div style={styles.overlay} role="dialog" aria-label="Calibración de la mirada" onPointerDown={unlockCalibrationAudio}>
      {shown ? (
        <Result
          shown={shown}
          source={source}
          hasBrow={hasBrow}
          onRetryAll={startAll}
          onRetryOne={retryOne}
          onTryBrow={tryBrow}
          onDone={() => onDone(shown.res.thresholds)}
          onCancel={onCancel}
        />
      ) : (
        state && <Running state={state} total={run?.steps.length ?? 0} faceOk={faceOk} source={source} onCancel={onCancel} />
      )}
    </div>
  );
}

function Running({ state, total, faceOk, source, onCancel }: { state: StepState; total: number; faceOk: boolean; source: FeatureFeed; onCancel?: () => void }) {
  const { step, phase } = state;
  const isBlink = step.bucket === "blink";
  const text = phase === "done" ? (isBlink ? "ABRÍ LOS OJOS" : "¡BIEN!") : step.text;
  return (
    <>
      <p style={styles.counter}>
        Paso {state.index + 1} de {total}
      </p>
      {onCancel && (
        <button style={{ ...styles.button, ...styles.secondary, ...styles.cancel }} onClick={onCancel}>
          Cancelar
        </button>
      )}
      <h1 style={{ ...styles.instruction, top: step.target === "up" ? "20%" : "12%", color: phase === "done" ? "var(--accent)" : "var(--text)" }}>{text}</h1>
      {phase === "countdown" && (
        <>
          <p style={{ ...styles.number, top: step.target === "up" ? "34%" : "26%" }}>{state.countdown}</p>
          {step.hint && <p style={{ ...styles.hint, top: step.target === "up" ? "52%" : "44%" }}>{step.hint}</p>}
        </>
      )}
      {!faceOk && <p style={styles.warn}>No te veo la cara</p>}
      <div
        style={{
          ...styles.square,
          ...TARGET_POS[step.target],
          background: SQUARE_COLOR[phase],
        }}
      >
        {phase === "active" && <div style={{ ...styles.squareFill, height: `${(1 - state.phaseProgress) * 100}%` }} />}
      </div>
      <CalibrationFeatureBars source={source} style={styles.barsLive} />
      <div style={styles.bar}>
        <div style={{ ...styles.barFill, width: `${state.totalProgress * 100}%` }} />
      </div>
    </>
  );
}

interface ResultProps {
  shown: Shown;
  source: FeatureFeed;
  hasBrow: boolean;
  onRetryAll: () => void;
  onRetryOne: (g: GestureKey) => void;
  onTryBrow: () => void;
  onDone: () => void;
  onCancel?: () => void;
}

function Result({ shown, source, hasBrow, onRetryAll, onRetryOne, onTryBrow, onDone, onCancel }: ResultProps) {
  const { res } = shown;
  const keys: GestureKey[] = ["left", "right", "up", "blink"];
  return (
    <div style={styles.result}>
      <h1 style={styles.title}>{!res.ok ? "No salió bien" : res.retry.length ? "Casi lista" : "Calibración lista"}</h1>
      {res.errors.map((m) => (
        <p key={m} style={styles.error}>
          {m}
        </p>
      ))}
      {res.ok && (
        <table style={styles.table}>
          <tbody>
            {keys.map((k) => {
              const bad = res.retry.includes(k);
              const label = k === "up" && shown.upSource === "brow" ? "arriba (cejas)" : GESTURE_LABEL[k];
              return (
                <tr key={k}>
                  <td style={styles.cell}>{label}</td>
                  <td style={{ ...styles.cell, textAlign: "right" }}>{res.thresholds[k].toFixed(3)}</td>
                  <td style={styles.cell}>
                    {bad ? (
                      <span style={styles.retryCell}>
                        <span style={styles.bad}>Repetí ese paso (uso el de fábrica)</span>
                        <button style={{ ...styles.button, ...styles.secondary, ...styles.small }} onClick={() => onRetryOne(k)}>
                          Repetir {GESTURE_LABEL[k]}
                        </button>
                      </span>
                    ) : (
                      <span style={styles.good}>OK</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {shown.notice && <p style={styles.error}>{shown.notice}</p>}
      {res.ok && res.offerBrow && (
        <div style={styles.browBox}>
          <p style={styles.hintStatic}>Mirar arriba se mueve poco. ¿Probamos con subir las cejas como "arriba"?</p>
          <button style={{ ...styles.button, ...styles.secondary, ...(hasBrow ? {} : styles.disabled) }} onClick={onTryBrow} disabled={!hasBrow}>
            Calibrar subir las cejas
          </button>
          {!hasBrow && <p style={styles.error}>La cámara todavía no manda la señal de cejas (browInnerUp en mediapipe-source.ts).</p>}
        </div>
      )}
      {res.ok && (
        <>
          <p style={styles.hintStatic}>Probá: las barras se ponen verdes al pasar el umbral</p>
          <CalibrationFeatureBars source={source} thresholds={res.thresholds} upSource={shown.upSource} style={styles.barsResult} />
        </>
      )}
      <div style={styles.buttons}>
        <button style={{ ...styles.button, ...styles.secondary }} onClick={onRetryAll}>
          Repetir todo
        </button>
        {onCancel && (
          <button style={{ ...styles.button, ...styles.secondary }} onClick={onCancel}>
            {res.ok ? "Cancelar" : "Salir sin guardar"}
          </button>
        )}
        {res.ok && (
          <button style={{ ...styles.button, ...styles.primary }} onClick={onDone} autoFocus>
            Listo
          </button>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 1000,
    background: "var(--bg)",
    color: "var(--text)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "var(--font)",
    overflow: "auto",
  },
  counter: { position: "absolute", top: "3vh", left: "3vw", fontSize: "2.2vw", color: "var(--text-2)", margin: 0 },
  instruction: { position: "absolute", left: 0, right: 0, margin: 0, fontSize: "min(6.5vw, 11vh)", fontWeight: 800, textAlign: "center" },
  number: { position: "absolute", margin: 0, fontSize: "min(11vw, 16vh)", fontWeight: 800, lineHeight: 1, color: "var(--text)" },
  hint: { position: "absolute", margin: "0 8vw", fontSize: "min(2.6vw, 4.4vh)", textAlign: "center", color: "var(--text-2)" },
  warn: { position: "absolute", bottom: "5.5vh", left: "50%", transform: "translateX(-50%)", margin: 0, fontSize: "min(2vw, 3.2vh)", lineHeight: 1.3, color: "var(--text)", fontWeight: 600, whiteSpace: "nowrap" },
  square: {
    position: "absolute",
    width: "8vw",
    height: "8vw",
    marginLeft: "-4vw",
    marginTop: "-4vw",
    borderRadius: 12,
    border: "0.4vw solid var(--text)",
    boxSizing: "border-box",
    overflow: "hidden",
    display: "flex",
    alignItems: "flex-end",
    transition: "opacity 0.15s",
  },
  squareFill: { width: "100%", background: "rgba(244, 241, 236, 0.35)" },
  bar: { position: "absolute", bottom: "4vh", left: "10vw", right: "10vw", height: 4, background: "var(--surface-2)", borderRadius: 2 },
  barFill: { height: "100%", background: "var(--accent)", borderRadius: 2 },
  barsLive: { position: "absolute", bottom: "10.5vh", width: "44vw", fontSize: "1.2vw", color: "var(--text-2)" },
  result: { display: "flex", flexDirection: "column", alignItems: "center", gap: "1.6vh", maxWidth: "88vw", padding: "4vh 0" },
  title: { fontSize: "4.5vw", fontWeight: 800, margin: 0 },
  table: { fontSize: "2.2vw", fontVariantNumeric: "tabular-nums", borderCollapse: "collapse" },
  cell: { padding: "0.6vh 1.5vw" },
  retryCell: { display: "inline-flex", alignItems: "center", gap: "1vw" },
  good: { color: "var(--accent)", fontWeight: 800 },
  bad: { color: "var(--danger)", fontWeight: 600, fontSize: "1.7vw" },
  error: { fontSize: "1.9vw", color: "var(--danger)", margin: 0, textAlign: "center" },
  hintStatic: { fontSize: "1.8vw", margin: 0, color: "var(--text-2)", textAlign: "center" },
  browBox: { display: "flex", flexDirection: "column", alignItems: "center", gap: "1vh", padding: "1.5vh 2vw", background: "var(--surface)", borderRadius: 12 },
  barsResult: { width: "60vw", fontSize: "1.5vw" },
  buttons: { display: "flex", gap: "2vw", marginTop: "1vh" },
  // Botones con fondo propio: no heredan colores globales.
  button: { fontSize: "2.2vw", padding: "1.1vh 2.6vw", borderRadius: 12, cursor: "pointer", fontWeight: 600, fontFamily: "inherit" },
  secondary: { background: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--line)" },
  primary: { background: "var(--accent)", color: "var(--accent-ink)", border: "1px solid var(--accent)", fontWeight: 800 },
  disabled: { opacity: 0.45, cursor: "not-allowed" },
  small: { fontSize: "1.5vw", padding: "0.6vh 1.2vw" },
  cancel: { position: "absolute", top: "3vh", right: "3vw", fontSize: "1.6vw" },
};

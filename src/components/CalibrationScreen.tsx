// Módulo A · Dueño: Integrante 1. Pantalla de calibración de ~20 s a pantalla completa.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { EyeFeatures, Thresholds } from "../modules/eye-tracking/gesture-detector.ts";
import type { MediaPipeGestureSource } from "../modules/eye-tracking/mediapipe-source.ts";
import {
  CALIBRATION_STEPS,
  computeThresholds,
  createSampler,
  saveThresholds,
  stepAt,
  validateSamples,
  type CalibrationCheck,
  type StepState,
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

type Result = { thresholds: Thresholds; check: CalibrationCheck };

/** Pitido corto con Web Audio (sin dependencias). */
function beep(kind: "close" | "open"): void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = kind === "close" ? 440 : 880;
    gain.gain.value = 0.2;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
    osc.onended = () => void ctx.close();
  } catch {
    /* sin audio: queda solo el texto */
  }
}

const TARGET_POS: Record<string, CSSProperties> = {
  center: { left: "50%", top: "55%" },
  left: { left: "6%", top: "55%" },
  right: { left: "94%", top: "55%" },
  up: { left: "50%", top: "8%" },
};

export function CalibrationScreen({ source, onDone, onCancel }: Props) {
  const [run, setRun] = useState(0); // cambia para repetir
  const [state, setState] = useState<StepState>(() => stepAt(0));
  const [faceOk, setFaceOk] = useState(true);
  const [result, setResult] = useState<Result | null>(null);
  const latest = useRef<EyeFeatures | null>(null);

  useEffect(() => {
    setResult(null);
    const sampler = createSampler();
    const t0 = performance.now();
    let lastIndex = -1;
    let raf = 0;

    const unsubscribe = source.onFeatures((f) => {
      latest.current = f;
      sampler.add(f, performance.now() - t0);
    });

    const tick = (): void => {
      const st = stepAt(performance.now() - t0);
      if (st.index !== lastIndex && !st.done) {
        lastIndex = st.index;
        if (st.step.beep) beep(st.step.beep);
      }
      setState(st);
      setFaceOk(latest.current?.facePresent ?? false);
      if (st.done) {
        const samples = sampler.samples();
        const check = validateSamples(samples);
        const thresholds = computeThresholds(samples);
        if (check.ok) saveThresholds(thresholds);
        setResult({ thresholds, check });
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

  return (
    <div style={styles.overlay} role="dialog" aria-label="Calibración de la mirada">
      {result ? (
        <div style={styles.result}>
          <h1 style={styles.title}>{result.check.ok ? "Calibración lista" : "No salió bien"}</h1>
          {result.check.ok && (
            <table style={styles.table}>
              <tbody>
                {(Object.keys(result.thresholds) as (keyof Thresholds)[]).map((k) => (
                  <tr key={k}>
                    <td style={styles.cell}>{k}</td>
                    <td style={{ ...styles.cell, textAlign: "right" }}>{result.thresholds[k].toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {result.check.ok && (
            <>
              <p style={styles.hint}>Probá: las barras se ponen verdes al pasar el umbral nuevo</p>
              <CalibrationFeatureBars source={source} thresholds={result.thresholds} style={styles.barsResult} />
            </>
          )}
          {[...result.check.errors, ...result.check.warnings].map((m) => (
            <p key={m} style={styles.note}>
              {m}
            </p>
          ))}
          <div style={styles.buttons}>
            <button style={styles.button} onClick={() => setRun((r) => r + 1)}>
              Repetir
            </button>
            {result.check.ok ? (
              <button style={{ ...styles.button, ...styles.primary }} onClick={() => onDone(result.thresholds)} autoFocus>
                Listo
              </button>
            ) : (
              onCancel && (
                <button style={styles.button} onClick={onCancel}>
                  Salir sin guardar
                </button>
              )
            )}
          </div>
        </div>
      ) : (
        <>
          <p style={styles.counter}>
            Paso {state.index + 1} de {CALIBRATION_STEPS.length}
          </p>
          <h1 style={styles.instruction}>{state.step.text}</h1>
          {!faceOk && <p style={styles.warn}>No te veo la cara</p>}
          {state.step.target !== "none" && (
            <div style={{ ...styles.target, ...TARGET_POS[state.step.target] }}>
              <div style={{ ...styles.ring, transform: `scale(${1 - state.stepProgress * 0.6})` }} />
            </div>
          )}
          <CalibrationFeatureBars source={source} style={styles.barsLive} />
          <div style={styles.bar}>
            <div style={{ ...styles.barFill, width: `${state.totalProgress * 100}%` }} />
          </div>
          {onCancel && (
            <button style={styles.cancel} onClick={onCancel}>
              Cancelar
            </button>
          )}
        </>
      )}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 1000,
    background: "#0b1020",
    color: "#f5f7ff",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "system-ui, sans-serif",
  },
  counter: { position: "absolute", top: "3vh", left: "3vw", fontSize: "2.2vw", opacity: 0.7, margin: 0 },
  instruction: { fontSize: "6vw", fontWeight: 800, textAlign: "center", margin: "0 5vw", position: "absolute", top: "22%" },
  warn: { position: "absolute", top: "38%", fontSize: "3vw", color: "#ffb84d", margin: 0 },
  target: {
    position: "absolute",
    width: "5vw",
    height: "5vw",
    marginLeft: "-2.5vw",
    marginTop: "-2.5vw",
    borderRadius: "50%",
    background: "#4dd4ff",
    boxShadow: "0 0 40px #4dd4ff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "left 0.3s, top 0.3s",
  },
  ring: { width: "100%", height: "100%", borderRadius: "50%", border: "0.4vw solid #fff", boxSizing: "border-box" },
  bar: { position: "absolute", bottom: "4vh", left: "10vw", right: "10vw", height: "1.2vh", background: "#ffffff22", borderRadius: 8 },
  barFill: { height: "100%", background: "#4dd4ff", borderRadius: 8 },
  cancel: { position: "absolute", top: "3vh", right: "3vw", fontSize: "1.6vw", padding: "0.6vw 1.4vw", borderRadius: 10, border: "none", cursor: "pointer" },
  result: { display: "flex", flexDirection: "column", alignItems: "center", gap: "2vh", maxWidth: "80vw" },
  title: { fontSize: "5vw", margin: 0 },
  table: { fontSize: "2.6vw", fontVariantNumeric: "tabular-nums", borderCollapse: "collapse" },
  cell: { padding: "0.4vh 2vw" },
  hint: { fontSize: "1.8vw", opacity: 0.7, margin: 0 },
  barsResult: { width: "60vw", fontSize: "1.6vw" },
  barsLive: { position: "absolute", bottom: "9vh", width: "44vw", fontSize: "1.3vw", opacity: 0.85 },
  note: { fontSize: "2vw", color: "#ffb84d", margin: 0, textAlign: "center" },
  buttons: { display: "flex", gap: "2vw", marginTop: "2vh" },
  button: { fontSize: "2.6vw", padding: "1.2vh 3vw", borderRadius: 14, border: "none", cursor: "pointer" },
  primary: { background: "#4dd4ff", color: "#0b1020", fontWeight: 800 },
};

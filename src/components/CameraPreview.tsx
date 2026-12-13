import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { GestureSource } from "../contracts/index.ts";
import type { EyeFeatures, GestureProgress, MediaPipeGestureSource, Thresholds } from "../modules/eye-tracking/index.ts";
import { upSignal } from "../modules/eye-tracking/mediapipe-source.ts";

function cameraSource(gestures: GestureSource): MediaPipeGestureSource | null {
  // Core envuelve la cámara para mantener el teclado como respaldo.
  const source = (gestures as GestureSource & { primary?: GestureSource }).primary ?? gestures;
  if (source.kind !== "mediapipe" || !("getProcessedFrames" in source) || !("getThresholds" in source)) return null;
  return source as MediaPipeGestureSource;
}

export function CameraPreview({ gestures }: { gestures: GestureSource }) {
  const ref = useRef<HTMLDivElement>(null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const camera = cameraSource(gestures);

  useEffect(() => {
    const video = camera?.video;
    if (!video || !ref.current) return;
    video.className = "camera";
    ref.current.appendChild(video);
    return () => video.remove();
  }, [camera]);

  if (gestures.kind === "keyboard") return <span>Gestos por teclado</span>;
  return (
    <div className="camera-slot">
      <div ref={ref} />
      {camera && (
        <details onToggle={(event) => setDiagnosticsOpen(event.currentTarget.open)} onKeyDown={(event) => {
          if (["Enter", " ", "ArrowLeft", "ArrowRight", "ArrowUp"].includes(event.key)) event.stopPropagation();
        }}>
          <summary>Diagnóstico ocular</summary>
          {diagnosticsOpen && <EyeTrackingDiagnostics camera={camera} />}
        </details>
      )}
    </div>
  );
}

const THRESHOLD_FIELDS = [
  { key: "left", label: "Izquierda", min: -1, max: -0.001 },
  { key: "right", label: "Derecha", min: 0.001, max: 1 },
  { key: "up", label: "UP", min: 0.001, max: 1 },
  { key: "blink", label: "Cierre", min: 0.001, max: 1 },
] as const;

function EyeTrackingDiagnostics({ camera }: { camera: MediaPipeGestureSource }) {
  const [features, setFeatures] = useState<EyeFeatures | null>(null);
  const [fps, setFps] = useState(0);
  const [progress, setProgress] = useState<GestureProgress>({ gesture: null, value: 0 });
  const [thresholds, setThresholds] = useState(() => camera.getThresholds());

  useEffect(() => {
    const unsubscribe = camera.onFeatures(setFeatures);
    const unsubscribeProgress = camera.onProgress((gesture, value) => {
      setProgress((previous) => previous.gesture === gesture && previous.value === value ? previous : { gesture, value });
    });
    let previousCount = camera.getProcessedFrames();
    let previousTime = performance.now();
    const interval = window.setInterval(() => {
      const count = camera.getProcessedFrames();
      const now = performance.now();
      setFps((count - previousCount) * 1000 / (now - previousTime));
      if (count === previousCount) {
        setFeatures(null);
        setProgress({ gesture: null, value: 0 });
      }
      previousCount = count;
      previousTime = now;
      setThresholds(camera.getThresholds());
    }, 1000);
    return () => {
      unsubscribe();
      unsubscribeProgress();
      window.clearInterval(interval);
    };
  }, [camera]);

  function applyThresholds(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const next: Thresholds = {
      left: Number(values.get("left")),
      right: Number(values.get("right")),
      up: Number(values.get("up")),
      blink: Number(values.get("blink")),
    };
    if (THRESHOLD_FIELDS.some(({ key, min, max }) => !Number.isFinite(next[key]) || next[key] < min || next[key] > max)) return;
    camera.setThresholds(next);
    setThresholds(camera.getThresholds());
  }

  return (
    <section aria-label="Diagnóstico ocular">
      <p>{fps.toFixed(1)} FPS procesados · {features ? (features.facePresent ? "Cara visible" : "Sin cara") : "Sin cuadros"}</p>
      <div><label>Horizontal {(features?.horizontal ?? 0).toFixed(3)} <meter min={-1} max={1} value={features?.horizontal ?? 0} /></label></div>
      <div><label>UP {(features?.up ?? 0).toFixed(3)} <meter min={0} max={1} value={features?.up ?? 0} /></label></div>
      {/* Lo que usa el detector: máx(cejas, mirada arriba) contra su umbral. Si no pasa el umbral, ↑ no sale. */}
      <div><label>
        UP efectivo {upSignal(features ?? { up: 0 }).toFixed(3)} / umbral {thresholds.up.toFixed(3)}
        {upSignal(features ?? { up: 0 }) >= thresholds.up ? " ✔" : ""} · cejas {((features as { brow?: number } | null)?.brow ?? 0).toFixed(3)}
        <meter min={0} max={1} low={thresholds.up} value={upSignal(features ?? { up: 0 })} />
      </label></div>
      <div><label>Cierre {(features?.blink ?? 0).toFixed(3)} <meter min={0} max={1} value={features?.blink ?? 0} /></label></div>
      <p>Gesto candidato {progress.gesture ?? "—"} · {Math.round(progress.value * 100)} %</p>
      <form onSubmit={applyThresholds} key={JSON.stringify(thresholds)}>
        <fieldset>
          <legend>Umbrales activos</legend>
          {THRESHOLD_FIELDS.map(({ key, label, min, max }) => (
            <div key={key}>
              <label>
                {label} {thresholds[key].toFixed(3)}{" "}
                <input name={key} aria-label={`Ajustar umbral ${label}`} type="number" required
                  min={min} max={max} step="any" defaultValue={thresholds[key]} style={{ width: "6em" }} />
              </label>
            </div>
          ))}
          <button type="submit">Aplicar en vivo</button>
        </fieldset>
      </form>
    </section>
  );
}

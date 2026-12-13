// Módulo A · Dueño: Integrante 1. Barras en vivo de las señales con sus umbrales, para calibrar en el lugar.
// Se usa dentro de CalibrationScreen o sola (por ejemplo en el panel de pruebas).
import { useEffect, useState, type CSSProperties } from "react";
import { DEFAULT_THRESHOLDS, type Thresholds } from "../modules/eye-tracking/gesture-detector.ts";
import type { MediaPipeGestureSource } from "../modules/eye-tracking/mediapipe-source.ts";
import { barPercent, loadThresholds, loadUpSource, type CalibFeatures, type UpSource } from "../modules/eye-tracking/calibration.ts";

type FeatureFeed = Pick<MediaPipeGestureSource, "onFeatures">;

interface Props {
  source: FeatureFeed;
  /** Umbrales a dibujar. Si no vienen: los guardados o los de fábrica. */
  thresholds?: Thresholds;
  /** Qué señal usa el umbral de "arriba". Si no viene: la guardada. */
  upSource?: UpSource;
  style?: CSSProperties;
}

interface BarProps {
  label: string;
  value: number;
  min: number;
  max: number;
  /** Marcas verticales de umbral. */
  marks: number[];
  active: boolean;
}

function Bar({ label, value, min, max, marks, active }: BarProps) {
  const zero = barPercent(0, min, max);
  const v = barPercent(value, min, max);
  return (
    <div style={s.row}>
      <span style={s.label}>{label}</span>
      <div style={s.track}>
        <div
          style={{
            ...s.fill,
            left: `${Math.min(zero, v)}%`,
            width: `${Math.abs(v - zero)}%`,
            background: active ? "var(--accent)" : "var(--text-2)",
          }}
        />
        {marks.map((m, i) => (
          <div key={i} style={{ ...s.mark, left: `${barPercent(m, min, max)}%` }} title={m.toFixed(3)} />
        ))}
      </div>
      <span style={s.value}>{value.toFixed(2)}</span>
    </div>
  );
}

export function CalibrationFeatureBars({ source, thresholds, upSource, style }: Props) {
  const [f, setF] = useState<CalibFeatures | null>(null);
  const [fallback] = useState<Thresholds>(() => loadThresholds() ?? DEFAULT_THRESHOLDS);
  const t = thresholds ?? fallback;
  const brows = (upSource ?? loadUpSource()) === "brow";

  useEffect(() => source.onFeatures((x) => setF({ ...x })), [source]);

  const h = f?.horizontal ?? 0;
  const up = f?.up ?? 0;
  const blink = f?.blink ?? 0;
  return (
    <div style={{ ...s.box, ...style }} aria-label="Señales de la mirada">
      <Bar label="horizontal" value={h} min={-1} max={1} marks={[t.left, t.right]} active={h <= t.left || h >= t.right} />
      <Bar label="up" value={up} min={0} max={1} marks={brows ? [] : [t.up]} active={!brows && up >= t.up} />
      <Bar label="blink" value={blink} min={0} max={1} marks={[t.blink]} active={blink >= t.blink} />
      {typeof f?.brow === "number" && <Bar label="cejas" value={f.brow} min={0} max={1} marks={brows ? [t.up] : []} active={brows && f.brow >= t.up} />}
      {f && !f.facePresent && <p style={s.warn}>Sin cara</p>}
    </div>
  );
}

const s: Record<string, CSSProperties> = {
  box: { display: "flex", flexDirection: "column", gap: 8, width: "100%", fontFamily: "var(--font)", color: "inherit" },
  row: { display: "grid", gridTemplateColumns: "7em 1fr 3.5em", alignItems: "center", gap: 10 },
  label: { color: "var(--text-2)" },
  track: { position: "relative", height: 18, background: "var(--surface-2)", borderRadius: 6, overflow: "hidden" },
  fill: { position: "absolute", top: 0, bottom: 0 },
  mark: { position: "absolute", top: -2, bottom: -2, width: 3, marginLeft: -1.5, background: "var(--text)" },
  value: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
  warn: { margin: 0, color: "var(--text)" },
};

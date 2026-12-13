// Módulo C · Motor de elección. Dueño: Integrante 3. Lógica pura (testeable sin red).
// Decide qué acciones mostrar según lo que la persona repite: frecuencia, recencia y hora del día.
// Jev (opcional) suma una probabilidad según el contexto; el motor nunca depende de Jev para funcionar.

import type { ExecutionStatus, IntentOption } from "../../contracts/index.ts";
import type { DesktopAction } from "./catalog.ts";

export interface ActionHistoryEntry {
  actionId: string;
  /** ms desde epoch. */
  at: number;
  outcome: ExecutionStatus;
}

export interface RankedAction {
  action: DesktopAction;
  score: number;
  reasons: string[];
}

export interface RankOptions extends AvailabilityOptions {
  /** Probabilidades de Jev por actionId (0 a 1), si se consultó. */
  jevProbabilities?: Record<string, number>;
  /** Ventana de frecuencia. */
  windowDays?: number;
  /** Vida media de la recencia. */
  halfLifeHours?: number;
}

const HOUR = 3_600_000;
export const WEIGHTS = { frequency: 0.4, recency: 0.25, timeOfDay: 0.2, prior: 0.15, jev: 0.3, recentFailure: 0.2, context: 0.6, alreadyPlaying: 0.3 };

/** Cuánto dura "hay algo sonando" después de abrir música o videos. */
export const MEDIA_WINDOW_MS = 2 * HOUR;

/** Regla determinista: hubo algo que suena (música, videos) en las últimas 2 h. */
export function isMediaActive(catalog: readonly DesktopAction[], history: readonly ActionHistoryEntry[], now: number): boolean {
  const starters = new Set(catalog.filter((a) => a.startsMedia).map((a) => a.id));
  return history.some((h) => starters.has(h.actionId) && h.outcome === "SUCCEEDED" && now - h.at <= MEDIA_WINDOW_MS);
}

export interface AvailabilityOptions {
  /** El sistema puede mandar teclas multimedia. Default false: sin certeza, no se ofrecen. */
  mediaKeys?: boolean;
}

/** Acciones disponibles en este contexto. Lo que depende de un contexto ausente o no soportado no se muestra. */
export function availableActions(
  catalog: readonly DesktopAction[],
  history: readonly ActionHistoryEntry[],
  now: number,
  opts: AvailabilityOptions = {},
): DesktopAction[] {
  const media = Boolean(opts.mediaKeys) && isMediaActive(catalog, history, now);
  return catalog.filter((a) => a.requires !== "media" || media);
}

export function rankActions(
  catalog: readonly DesktopAction[],
  history: readonly ActionHistoryEntry[],
  now: number,
  opts: RankOptions = {},
): RankedAction[] {
  const windowMs = (opts.windowDays ?? 14) * 24 * HOUR;
  const halfLife = opts.halfLifeHours ?? 24;
  const hourNow = new Date(now).getHours();

  const mediaOn = isMediaActive(catalog, history, now);
  return availableActions(catalog, history, now, opts)
    .map((action) => {
      const uses = history.filter((h) => h.actionId === action.id && now - h.at <= windowMs);
      const ok = uses.filter((h) => h.outcome === "SUCCEEDED");
      const reasons: string[] = [];

      const frequency = Math.min(1, Math.log1p(ok.length) / Math.log1p(10));
      if (ok.length) reasons.push(`usada ${ok.length} ${ok.length === 1 ? "vez" : "veces"}`);

      const last = ok.reduce((m, h) => Math.max(m, h.at), -Infinity);
      const hoursSince = Number.isFinite(last) ? (now - last) / HOUR : Infinity;
      const recency = Number.isFinite(hoursSince) ? Math.pow(0.5, hoursSince / halfLife) : 0;
      if (Number.isFinite(hoursSince)) reasons.push(`última vez hace ${formatHours(hoursSince)}`);

      const nearHour = ok.filter((h) => circularHourDistance(new Date(h.at).getHours(), hourNow) <= 1).length;
      const timeOfDay = ok.length ? nearHour / ok.length : 0;
      if (timeOfDay >= 0.5) reasons.push("suele usarla a esta hora");

      const failedRecently = uses.some((h) => h.outcome === "FAILED" && now - h.at < 2 * HOUR);
      if (failedRecently) reasons.push("falló hace poco");

      let score =
        WEIGHTS.frequency * frequency +
        WEIGHTS.recency * recency +
        WEIGHTS.timeOfDay * timeOfDay +
        WEIGHTS.prior * action.priority -
        (failedRecently ? WEIGHTS.recentFailure : 0);

      // Contexto: si hay algo sonando, controlarlo es lo más probable.
      if (action.requires === "media") {
        score += WEIGHTS.context;
        reasons.push("hay algo sonando");
      } else if (mediaOn && action.startsMedia) {
        score -= WEIGHTS.alreadyPlaying;
        reasons.push("ya hay algo sonando");
      }

      const p = opts.jevProbabilities?.[action.id];
      if (p !== undefined) {
        score = (1 - WEIGHTS.jev) * score + WEIGHTS.jev * p;
        reasons.push(`Jev ${p.toFixed(2)}`);
      }
      if (!reasons.length) reasons.push("sugerida por defecto");
      return { action, score: round(score), reasons };
    })
    .sort((a, b) => b.score - a.score || b.action.priority - a.action.priority);
}

/**
 * Convierte el ranking en opciones para la interfaz. Una acción con variantes (música) se ofrece como
 * varias opciones con el mismo actionId y otro goal: la persona elige con la mirada qué quiere escuchar,
 * y Jev interpreta ese objetivo al ejecutar. Contrato sin cambios (IntentOption DESKTOP_ACTION).
 */
export function toIntentOptions(ranked: readonly RankedAction[], stamp: string, limit: number): IntentOption[] {
  return ranked
    .flatMap((r) => {
      const variants = r.action.intents?.length ? r.action.intents : [{ label: r.action.label, goal: r.action.goal }];
      return variants.map((v, i) => ({
        id: `act-${r.action.id}${variants.length > 1 ? `-${i}` : ""}-${stamp}`,
        kind: "DESKTOP_ACTION" as const,
        label: v.label,
        source: "choice_engine" as const,
        score: r.score,
        payload: { actionId: r.action.id, goal: v.goal },
      }));
    })
    .slice(0, limit);
}

function circularHourDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 24;
  return Math.min(d, 24 - d);
}

function formatHours(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} días`;
}

const round = (x: number): number => Math.round(x * 1000) / 1000;

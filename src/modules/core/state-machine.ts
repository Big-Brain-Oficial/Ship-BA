// Módulo D · Máquina de estados del producto. Dueño: Integrante 4.
// PURA: (estado, evento) → (estado nuevo, efectos). Sin red, sin DOM, sin timers. Se testea en Node.
// El orquestador ejecuta los efectos y devuelve los resultados como eventos.
//
// Modos (viven en CoreState, no en los contratos): Inicio, Módulo 1 (conversar) y Módulo 2 (usar la compu).
//
// Gestos (ver docs/ARCHITECTURE.md):
//   Listening en Inicio   : ← conversar (Módulo 1) · → usar mi compu (Módulo 2: menú de acciones)
//                           ↑ ayuda urgente: abre el menú y dice en voz alta HELP_CALL_TEXT (voz local, sin red)
//                           (pregunta oída → pasa a conversar y genera respuestas)
//   Listening en Módulo 1 : ↑ ayuda urgente · → frases frecuentes · ← vuelve al Inicio
//                           (pregunta oída → respuestas)
//   En los dos, parpadeo largo reanuda la escucha (y la pausa, con VITE_BLINK_PAUSE=true).
//   Módulo 2 no tiene Escuchando: al terminar o salir (↑ sin más páginas) vuelve al Inicio.
//   Selecting : ← / → resalta opción · ↑ otras (siguiente página; en respuestas, pide nuevas;
//               si ya no hay más, vuelve a Escuchando)
//   Confirming: parpadeo largo confirma · ← / → cambia · ↑ otras (igual que en Selecting)
//   Speaking  : ↑ corta la voz
//   Executing : ↑ cancela en el acto (no espera al servidor) · cara perdida pausa · parpadeo largo reanuda
//   Completed / Cancelled / Error: cualquier gesto vuelve a Listening

import type {
  AppPhase,
  ConfirmedIntent,
  ConversationTurn,
  DesktopTask,
  ExecutionEvent,
  GestureEvent,
  IntentOption,
  MenuKind,
  TrackingEvent,
} from "../../contracts/index.ts";

/** Inicio, Módulo 1 (conversar) o Módulo 2 (usar la compu). */
export type AppMode = "home" | "conversation" | "computer";

/** Lo que se dice en voz alta al pedir ayuda urgente desde el Inicio. Fija: no depende de red ni del LLM. */
export const HELP_CALL_TEXT = "Necesito ayuda, vení por favor.";

export interface CoreState {
  phase: AppPhase;
  mode: AppMode;
  menu: MenuKind | null;
  options: IntentOption[];
  page: number;
  /** Índice absoluto en `options` de la opción resaltada. */
  highlighted: number | null;
  /** Para descartar respuestas viejas que llegan tarde. */
  requestId: number;
  partialTranscript: string;
  transcript: string;
  turns: ConversationTurn[];
  rejected: string[];
  confirmed: ConfirmedIntent | null;
  taskId: string | null;
  execution: ExecutionEvent | null;
  /** Última decisión de Jev (o del mock) en la tarea actual, para mostrarla en pantalla. */
  decision: ExecutionEvent["decision"] | null;
  faceLost: boolean;
  error: string | null;
  lastGesture: GestureEvent | null;
}

export type CoreEvent =
  | { type: "GESTURE"; event: GestureEvent }
  | { type: "TRACKING"; event: TrackingEvent }
  | { type: "TRANSCRIPT"; text: string; final: boolean }
  | { type: "OPTIONS_READY"; requestId: number; options: IntentOption[] }
  | { type: "OPTIONS_FAILED"; requestId: number; message: string }
  | { type: "OPEN_MENU"; menu: Exclude<MenuKind, "answers"> }
  /** Clic en un módulo de la pantalla de inicio (o volver a ella). */
  | { type: "GO"; mode: AppMode }
  | { type: "PICK"; optionId: string; by: "CLICK" | "KEYBOARD" }
  | { type: "SPEECH_DONE" }
  | { type: "EXECUTION"; event: ExecutionEvent }
  | { type: "CANCEL" }
  | { type: "RESET" };

export type Effect =
  | { type: "GENERATE"; requestId: number; transcript: string; turns: ConversationTurn[]; rejected: string[] }
  | { type: "LOAD_ACTIONS"; requestId: number }
  | { type: "PREFETCH"; texts: string[] }
  | { type: "SPEAK"; text: string; urgent: boolean }
  | { type: "CANCEL_SPEECH" }
  | { type: "RUN_TASK"; task: DesktopTask }
  | { type: "PAUSE_TASK"; taskId: string }
  | { type: "RESUME_TASK"; taskId: string }
  | { type: "CANCEL_TASK"; taskId: string }
  | { type: "SCHEDULE_RESET"; ms: number }
  /** Pausar o reanudar la escucha del micrófono (el estado vive en el módulo B). */
  | { type: "TOGGLE_LISTENING" };

export interface ReducerContext {
  now: () => number;
  newId: (prefix: string) => string;
  quickHelp: IntentOption[];
  frequent: IntentOption[];
  pageSize: number;
  resetAfterMs: number;
  maxTurns: number;
  desktopEnabled: boolean;
  /** Solo diálogo: ↑ en Escuchando dice la ayuda; ↑ al elegir pide 2 respuestas nuevas; ↑ con una marcada desmarca. */
  soloDialog?: boolean;
  /** Frases locales para completar "otras" si el LLM falla, tarda o repite. Sin red. */
  localAnswers?: IntentOption[];
}

export interface Transition {
  state: CoreState;
  effects: Effect[];
}

export function initialState(mode: AppMode = "home"): CoreState {
  return {
    phase: "Listening",
    mode,
    menu: null,
    options: [],
    page: 0,
    highlighted: null,
    requestId: 0,
    partialTranscript: "",
    transcript: "",
    turns: [],
    rejected: [],
    confirmed: null,
    taskId: null,
    execution: null,
    decision: null,
    faceLost: false,
    error: null,
    lastGesture: null,
  };
}

export function reduce(s: CoreState, ev: CoreEvent, ctx: ReducerContext): Transition {
  const none = (state: CoreState): Transition => ({ state, effects: [] });

  // ---- Eventos globales ----
  if (ev.type === "TRACKING") {
    const faceLost = ev.event.status === "FACE_LOST";
    const effects: Effect[] = [];
    if (faceLost && s.phase === "Executing" && s.taskId && s.execution?.status !== "PAUSED") {
      effects.push({ type: "PAUSE_TASK", taskId: s.taskId });
    }
    return { state: { ...s, faceLost }, effects };
  }

  if (ev.type === "RESET") return none(toListening(s));

  if (ev.type === "PICK") {
    const option = s.options.find((o) => o.id === ev.optionId) ?? ctx.quickHelp.find((o) => o.id === ev.optionId) ?? ctx.frequent.find((o) => o.id === ev.optionId);
    if (!option) return none(s);
    // Ayuda urgente durante una ejecución: se dice sin cortar la tarea.
    if (s.phase === "Executing" && option.kind === "SPEAK") return { state: s, effects: [{ type: "SPEAK", text: option.payload.text, urgent: true }] };
    return confirm(s, option, ev.by, ctx);
  }

  if (ev.type === "CANCEL") {
    if (s.phase === "Speaking") return { state: { ...s, phase: "Cancelled" }, effects: [{ type: "CANCEL_SPEECH" }, reset(ctx)] };
    if (s.phase === "Executing" && s.taskId) return cancelTask(s, ctx);
    return none(toListening(s));
  }

  if (ev.type === "TRANSCRIPT") {
    if (!ev.final) return none({ ...s, partialTranscript: ev.text });
    // Una pregunta nueva reemplaza lo que se estaba eligiendo, pero no interrumpe voz ni ejecución.
    // En el Módulo 2 se está usando la compu: lo que se oye no saca de ahí.
    if (s.phase === "Speaking" || s.phase === "Executing" || s.phase === "Confirming" || s.mode === "computer") {
      return none({ ...s, partialTranscript: ev.text });
    }
    const turns = pushTurn(s.turns, { speaker: "partner", text: ev.text, timestamp: ctx.now() }, ctx.maxTurns);
    // Desde el Inicio, una pregunta lleva a conversar.
    return startAnswers({ ...s, mode: "conversation", transcript: ev.text, partialTranscript: "", turns, rejected: [] });
  }

  if (ev.type === "OPTIONS_READY") {
    if (ev.requestId !== s.requestId || s.phase !== "Generating") return none(s);
    const options = ev.options;
    // "Otras" en solo diálogo: 2 nuevas, nunca una ya mostrada; si faltan, frases locales no mostradas.
    if (ctx.soloDialog && s.menu === "answers" && s.rejected.length > 0) {
      const fresh = freshAnswers(ev.options, s.rejected, ctx);
      if (fresh.length === 0) return none(toListening(s));
      return { state: { ...s, phase: "Selecting", options: fresh, page: 0, highlighted: null, error: null }, effects: prefetch(fresh, 0, ctx) };
    }
    // Ya no hay más opciones (por ejemplo, todas descartadas con "otras"): volver a Escuchando.
    if (options.length === 0) return none(toListening(s));
    return {
      state: { ...s, phase: "Selecting", options, page: 0, highlighted: null, error: null },
      effects: prefetch(options, 0, ctx),
    };
  }

  if (ev.type === "OPTIONS_FAILED") {
    if (ev.requestId !== s.requestId) return none(s);
    if (ctx.soloDialog && s.menu === "answers" && s.rejected.length > 0 && s.phase === "Generating") {
      const fresh = freshAnswers([], s.rejected, ctx);
      if (fresh.length) return { state: { ...s, phase: "Selecting", options: fresh, page: 0, highlighted: null, error: null }, effects: [] };
    }
    return { state: { ...s, phase: "Error", error: ev.message }, effects: [reset(ctx, 3000)] };
  }

  if (ev.type === "SPEECH_DONE") {
    if (s.phase !== "Speaking") return none(s);
    return { state: { ...s, phase: "Completed" }, effects: [reset(ctx)] };
  }

  if (ev.type === "EXECUTION") {
    if (ev.event.taskId !== s.taskId) return none(s);
    const st = ev.event.status;
    const next: CoreState = { ...s, execution: ev.event, decision: ev.event.decision ?? s.decision };
    if (st === "SUCCEEDED") return { state: { ...next, phase: "Completed" }, effects: [reset(ctx, 2500)] };
    if (st === "CANCELLED") return { state: { ...next, phase: "Cancelled" }, effects: [reset(ctx)] };
    if (st === "FAILED") return { state: { ...next, phase: "Error", error: ev.event.message }, effects: [reset(ctx, 4000)] };
    return none(next);
  }

  if (ev.type === "OPEN_MENU") {
    // Ayuda urgente por clic: tiene que poder abrirse siempre. Si había voz o tarea, se cortan primero.
    const cut: Effect[] = [];
    if (s.phase === "Speaking") cut.push({ type: "CANCEL_SPEECH" });
    if (s.phase === "Executing" && s.taskId) cut.push({ type: "CANCEL_TASK", taskId: s.taskId });
    const base = cut.length ? { ...s, taskId: null } : s;
    const t = ev.menu === "actions" ? openMenu({ ...base, mode: "computer" }, "actions", ctx) : openMenu(base, ev.menu, ctx);
    return { state: t.state, effects: [...cut, ...t.effects] };
  }

  if (ev.type === "GO") {
    if (ev.mode === "computer") return openMenu({ ...toListening(s), mode: "computer" }, "actions", ctx);
    return none({ ...toListening(s), mode: ev.mode });
  }

  // ---- Gestos según la fase ----
  const g = ev.event.gesture;
  const st = { ...s, lastGesture: ev.event };

  switch (s.phase) {
    case "Listening":
      if (ctx.soloDialog) {
        // Un gesto: la ayuda se dice ya, con voz local y sin red. ← / → no hacen nada acá.
        if (g === "UP") return { state: { ...st, phase: "Speaking", confirmed: null }, effects: [{ type: "SPEAK", text: HELP_CALL_TEXT, urgent: true }] };
        if (g === "BLINK_LONG") return { state: st, effects: [{ type: "TOGGLE_LISTENING" }] };
        return none(st);
      }
      if (g === "UP" && st.mode === "home") {
        // Un solo gesto alcanza para pedir ayuda: se dice ya y queda el menú para precisar.
        const t = openMenu(st, "quick_help", ctx);
        return { state: t.state, effects: [{ type: "SPEAK", text: HELP_CALL_TEXT, urgent: true }, ...t.effects] };
      }
      if (g === "UP") return openMenu(st, "quick_help", ctx);
      if (st.mode === "conversation") {
        if (g === "RIGHT") return openMenu(st, "frequent", ctx);
        if (g === "LEFT") return none({ ...st, mode: "home" });
      } else {
        if (g === "LEFT") return none({ ...st, mode: "conversation" });
        if (g === "RIGHT") return openMenu({ ...st, mode: "computer" }, "actions", ctx);
      }
      if (g === "BLINK_LONG") return { state: st, effects: [{ type: "TOGGLE_LISTENING" }] };
      return none(st);

    case "Generating":
      if (g === "UP") return { state: { ...st, phase: "Cancelled", requestId: st.requestId + 1 }, effects: [reset(ctx)] };
      return none(st);

    case "Selecting": {
      if (g === "LEFT" || g === "RIGHT") {
        const idx = st.page * ctx.pageSize + (g === "LEFT" ? 0 : 1);
        if (idx >= st.options.length) return none(st);
        return none({ ...st, phase: "Confirming", highlighted: idx });
      }
      if (g === "UP" && ctx.soloDialog && st.menu === "answers") {
        // Otras: SIEMPRE 2 nuevas del LLM, mandándole todas las ya mostradas para esta pregunta.
        const shown = st.options.slice(st.page * ctx.pageSize, st.page * ctx.pageSize + ctx.pageSize).map((o) => o.label);
        return startAnswers({ ...st, rejected: [...st.rejected, ...shown] });
      }
      if (g === "UP" && ctx.soloDialog) {
        // Menús fijos: siguiente página y, al final, de vuelta a las primeras.
        const pages = Math.ceil(st.options.length / ctx.pageSize);
        if (pages <= 1) return none(toListening(st));
        const page = (st.page + 1) % pages;
        return { state: { ...st, page, highlighted: null }, effects: prefetch(st.options, page, ctx) };
      }
      if (g === "UP") return others(st, ctx);
      return none(st);
    }

    case "Confirming": {
      if (g === "LEFT" || g === "RIGHT") {
        const idx = st.page * ctx.pageSize + (g === "LEFT" ? 0 : 1);
        return none(idx < st.options.length ? { ...st, highlighted: idx } : st);
      }
      // Mirar una tarjeta la resalta: ↑ tiene que seguir trayendo otras, no "volver".
      if (g === "UP" && ctx.soloDialog) return none({ ...st, phase: "Selecting", highlighted: null }); // desmarca
      if (g === "UP") return others({ ...st, phase: "Selecting", highlighted: null }, ctx);
      if (g === "BLINK_LONG" && st.highlighted !== null) {
        const option = st.options[st.highlighted];
        if (option) return confirm(st, option, "BLINK_LONG", ctx);
      }
      return none(st);
    }

    case "Speaking":
      if (g === "UP") return { state: { ...st, phase: "Cancelled" }, effects: [{ type: "CANCEL_SPEECH" }, reset(ctx)] };
      return none(st);

    case "Executing":
      if (g === "UP" && st.taskId) return cancelTask(st, ctx);
      if (g === "BLINK_LONG" && st.taskId && st.execution?.status === "PAUSED") {
        return { state: st, effects: [{ type: "RESUME_TASK", taskId: st.taskId }] };
      }
      return none(st);

    case "Completed":
    case "Cancelled":
    case "Error":
      return none(toListening(st));
  }
}

// ---------- helpers ----------

/** Hasta `pageSize` respuestas que no se hayan mostrado: primero las del LLM, después las locales. */
function freshAnswers(fromLlm: IntentOption[], shown: string[], ctx: ReducerContext): IntentOption[] {
  const seen = new Set(shown.map((t) => t.trim().toLowerCase()));
  const out: IntentOption[] = [];
  for (const o of [...fromLlm, ...(ctx.localAnswers ?? [])]) {
    const k = o.label.trim().toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(o);
    if (out.length === ctx.pageSize) break;
  }
  return out;
}

/** ↑ al elegir: siguiente página; en respuestas, una tanda nueva sin repetir; si no hay más, a Escuchando. */
function others(s: CoreState, ctx: ReducerContext): Transition {
  const pages = Math.ceil(s.options.length / ctx.pageSize);
  if (s.page + 1 < pages) {
    const page = s.page + 1;
    return { state: { ...s, page, highlighted: null }, effects: prefetch(s.options, page, ctx) };
  }
  if (s.menu === "answers") {
    const rejected = [...s.rejected, ...s.options.map((o) => o.label)];
    return startAnswers({ ...s, rejected });
  }
  return none(toListening(s));
}

const none = (state: CoreState): Transition => ({ state, effects: [] });

function startAnswers(s: CoreState): Transition {
  const requestId = s.requestId + 1;
  return {
    state: { ...s, phase: "Generating", menu: "answers", options: [], page: 0, highlighted: null, requestId, error: null },
    effects: [{ type: "GENERATE", requestId, transcript: s.transcript, turns: s.turns, rejected: s.rejected }],
  };
}

function openMenu(s: CoreState, menu: Exclude<MenuKind, "answers">, ctx: ReducerContext): Transition {
  if (menu === "actions") {
    if (!ctx.desktopEnabled) return { state: { ...s, phase: "Error", error: "Las acciones en la compu están apagadas" }, effects: [reset(ctx)] };
    const requestId = s.requestId + 1;
    return {
      state: { ...s, phase: "Generating", menu, options: [], page: 0, highlighted: null, requestId, error: null },
      effects: [{ type: "LOAD_ACTIONS", requestId }],
    };
  }
  const options = menu === "quick_help" ? ctx.quickHelp : ctx.frequent;
  return {
    state: { ...s, phase: "Selecting", menu, options, page: 0, highlighted: null, error: null },
    effects: prefetch(options, 0, ctx),
  };
}

function confirm(s: CoreState, option: IntentOption, by: ConfirmedIntent["confirmedBy"], ctx: ReducerContext): Transition {
  const confirmed: ConfirmedIntent = { option, confirmedAt: ctx.now(), confirmedBy: by };
  if (option.kind === "SPEAK") {
    const turns = pushTurn(s.turns, { speaker: "user", text: option.payload.text, timestamp: ctx.now() }, ctx.maxTurns);
    return {
      state: { ...s, phase: "Speaking", confirmed, turns },
      effects: [{ type: "SPEAK", text: option.payload.text, urgent: Boolean(option.urgent) }],
    };
  }
  const task: DesktopTask = {
    taskId: ctx.newId("task"),
    intentId: option.id,
    actionId: option.payload.actionId,
    goal: option.payload.goal,
    requestedAt: ctx.now(),
  };
  return {
    state: { ...s, phase: "Executing", confirmed, taskId: task.taskId, execution: null, decision: null },
    effects: [{ type: "RUN_TASK", task }],
  };
}

/** Cancela en el acto: no se espera el CANCELLED del servidor (puede no llegar nunca).
 *  Se suelta el taskId para que los eventos tardíos de esa tarea se ignoren. */
function cancelTask(s: CoreState, ctx: ReducerContext): Transition {
  const taskId = s.taskId!;
  return {
    state: { ...s, phase: "Cancelled", taskId: null },
    effects: [{ type: "CANCEL_TASK", taskId }, reset(ctx)],
  };
}

/** Vuelve a Escuchando del modo actual. El Módulo 2 no tiene Escuchando: vuelve al Inicio. */
function toListening(s: CoreState): CoreState {
  return {
    ...s,
    phase: "Listening",
    mode: s.mode === "computer" ? "home" : s.mode,
    menu: null,
    options: [],
    page: 0,
    highlighted: null,
    confirmed: null,
    taskId: null,
    error: null,
    requestId: s.requestId + 1,
  };
}

function prefetch(options: IntentOption[], page: number, ctx: ReducerContext): Effect[] {
  const texts = options
    .slice(page * ctx.pageSize, page * ctx.pageSize + ctx.pageSize)
    .flatMap((o) => (o.kind === "SPEAK" && !o.urgent ? [o.payload.text] : []));
  return texts.length ? [{ type: "PREFETCH", texts }] : [];
}

function pushTurn(turns: ConversationTurn[], t: ConversationTurn, max: number): ConversationTurn[] {
  return [...turns, t].slice(-max);
}

const reset = (ctx: ReducerContext, ms = ctx.resetAfterMs): Effect => ({ type: "SCHEDULE_RESET", ms });

/** Opciones de la página visible: [izquierda, derecha]. */
export function visibleOptions(s: CoreState, pageSize: number): IntentOption[] {
  return s.options.slice(s.page * pageSize, s.page * pageSize + pageSize);
}

// Módulo D · Arma la app en el navegador: elige implementación real o mock de cada módulo
// según config + /api/health, y deja registrado qué es mock para mostrarlo con honestidad.

import type { DesktopClient, GestureSource, HealthResponse, IntentGenerator, SpeechSynthesizer, Transcriber } from "../../contracts/index.ts";
import { config } from "../../config/index.ts";
import { DEMO_PROFILE } from "../../config/profile.ts";
import { createGestureSource, KeyboardGestureSource } from "../eye-tracking/index.ts";
import {
  BrowserSpeechSynthesizer,
  ClonedVoiceSynthesizer,
  FALLBACK_ANSWERS,
  FREQUENT,
  HttpIntentGenerator,
  QUICK_HELP,
  speechGate,
  TextTranscriber,
  WebSpeechTranscriber,
} from "../communication/index.ts";
import { HttpDesktopClient } from "../desktop-execution/index.ts";
import { MockDesktopClient, MockIntentGenerator } from "../../mocks/index.ts";
import { Orchestrator } from "./orchestrator.ts";
import { MergedGestureSource } from "./merged-gestures.ts";
import { withListeningAction } from "./listening-action.ts";

export interface Runtime {
  orch: Orchestrator;
  gestures: GestureSource;
  /** Presente si los gestos vienen del teclado (respaldo / pruebas). */
  keyboard: KeyboardGestureSource | null;
  /** Presente si la pregunta se tipea (harness). */
  textInput: TextTranscriber | null;
  /** Pausa de la escucha (parpadeo largo o tecla M). Solo con micrófono: con pregunta tipeada es null. */
  listening: typeof speechGate | null;
  desktop: DesktopClient | null;
  health: HealthResponse | null;
  /** Qué partes están simuladas. La UI lo muestra. */
  mocks: string[];
}

/** Con el parpadeo largo siempre se puede volver a escuchar; pausar, solo si está habilitado. */
export const blinkToggles = (muted: boolean, blinkPause: boolean): boolean => muted || blinkPause;

export async function createRuntime(): Promise<Runtime> {
  const mocks: string[] = [];
  let health: HealthResponse | null = null;
  try {
    const r = await fetch(`${config.apiBase}/api/health`);
    if (r.ok) health = (await r.json()) as HealthResponse;
  } catch {
    /* sin servidor local */
  }

  // Con MediaPipe, el teclado queda igual activo como respaldo oculto (plan B de DEMO.md).
  const primary = await createGestureSource(config.gestureSource);
  let gestures: GestureSource = primary;
  let keyboard: KeyboardGestureSource | null;
  if (primary instanceof KeyboardGestureSource) {
    keyboard = primary;
    mocks.push("gestos: teclado");
  } else {
    keyboard = new KeyboardGestureSource();
    gestures = new MergedGestureSource(primary, keyboard);
  }

  let transcriber: Transcriber;
  let textInput: TextTranscriber | null = null;
  if (config.transcriber === "webspeech") transcriber = new WebSpeechTranscriber();
  else {
    textInput = new TextTranscriber();
    transcriber = textInput;
    mocks.push("pregunta: tipeada");
  }

  let generator: IntentGenerator;
  let desktop: DesktopClient | null;
  let tts: SpeechSynthesizer;
  if (health) {
    generator = new HttpIntentGenerator(config.apiBase, config.suggestTimeoutMs);
    if (health.providers.llm === "mock") mocks.push("LLM: mock");
    tts = health.providers.tts === "elevenlabs" ? new ClonedVoiceSynthesizer(config.apiBase) : new BrowserSpeechSynthesizer();
    desktop = health.providers.desktop === "disabled" ? null : new HttpDesktopClient(config.apiBase);
    if (health.providers.decision === "mock") mocks.push("Jev: mock");
    if (health.providers.desktop === "dry_run") mocks.push("escritorio: simulado");
  } else {
    generator = new MockIntentGenerator();
    tts = new BrowserSpeechSynthesizer();
    desktop = new MockDesktopClient();
    mocks.push("sin servidor: LLM, Jev y escritorio simulados");
  }

  // Con micrófono, la persona lo prende y apaga sola desde "Usar mi compu".
  if (desktop && !textInput) desktop = withListeningAction(desktop, speechGate);

  const orch = new Orchestrator({
    gestures,
    transcriber,
    generator,
    tts,
    desktop,
    profile: DEMO_PROFILE,
    quickHelp: QUICK_HELP,
    frequent: FREQUENT,
    pageSize: config.pageSize,
    resetAfterMs: config.resetAfterMs,
    maxTurns: config.maxTurns,
    soloDialog: config.soloDialog,
    localAnswers: [...FALLBACK_ANSWERS, ...FREQUENT],
    toggleListening: textInput
      ? undefined
      : () => {
          if (blinkToggles(speechGate.isMuted(), config.blinkPause)) speechGate.toggleMuted();
        },
  });
  await orch.start();
  if (gestures instanceof MergedGestureSource && gestures.primaryError) mocks.push(`gestos: teclado (cámara falló: ${gestures.primaryError.message})`);
  return { orch, gestures, keyboard, textInput, listening: textInput ? null : speechGate, desktop, health, mocks };
}

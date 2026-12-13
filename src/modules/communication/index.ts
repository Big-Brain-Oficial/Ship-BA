// Módulo B · API pública del lado navegador.
export { QUICK_HELP, FREQUENT, FALLBACK_ANSWERS } from "./phrases.ts";
export { TextTranscriber, WebSpeechTranscriber, type TranscriberStatus } from "./transcribers.ts";
export {
  BrowserSpeechSynthesizer,
  ClonedVoiceSynthesizer,
  beep,
  installAudioUnlock,
  listSpanishVoices,
  VOICE_STORAGE_KEY,
  VOICE_GENDER_KEY,
} from "./synthesizers.ts";
export { HttpIntentGenerator } from "./http-intent-generator.ts";
export { speechGate } from "./speech-gate.ts";

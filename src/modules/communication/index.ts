// Módulo B · API pública del lado navegador.
export { QUICK_HELP, FREQUENT, FALLBACK_ANSWERS } from "./phrases.ts";
export { TextTranscriber, WebSpeechTranscriber } from "./transcribers.ts";
export { BrowserSpeechSynthesizer, ClonedVoiceSynthesizer, beep } from "./synthesizers.ts";
export { HttpIntentGenerator } from "./http-intent-generator.ts";

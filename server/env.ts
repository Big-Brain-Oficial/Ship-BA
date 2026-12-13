// Dueño: Integrante 4. Lee .env (Node 22: process.loadEnvFile) y expone valores tipados.
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

/** Suma al PATH las carpetas de Windows que falten: en algunas notebooks no está la de PowerShell y las acciones no abren. Pura. */
export function withWindowsTools(path: string, systemRoot: string): string {
  const norm = (d: string): string => d.trim().replace(/\\+$/, "").toLowerCase();
  const have = new Set(path.split(";").map(norm));
  const need = [`${systemRoot}\\System32`, `${systemRoot}\\System32\\WindowsPowerShell\\v1.0`];
  return [path, ...need.filter((d) => !have.has(norm(d)))].join(";");
}

if (process.platform === "win32") process.env.PATH = withWindowsTools(process.env.PATH ?? "", process.env.SystemRoot ?? "C:\\Windows");

const str = (k: string, d = ""): string => process.env[k] ?? d;
const num = (k: string, d: number): number => (process.env[k] ? Number(process.env[k]) : d);
const bool = (k: string, d: boolean): boolean => (process.env[k] ? process.env[k] === "true" : d);

export const env = {
  port: num("API_PORT", 8787),
  llm: {
    provider: str("LLM_PROVIDER", "mock") as "mock" | "openai",
    baseUrl: str("LLM_BASE_URL", "https://api.openai.com/v1"),
    apiKey: str("LLM_API_KEY"),
    model: str("LLM_MODEL"),
    fallbackModel: str("LLM_FALLBACK_MODEL"),
    timeoutMs: num("LLM_TIMEOUT_MS", 4000),
  },
  tts: {
    provider: str("TTS_PROVIDER", "browser") as "browser" | "elevenlabs",
    apiKey: str("ELEVENLABS_API_KEY"),
    voiceId: str("ELEVENLABS_VOICE_ID"),
    modelId: str("ELEVENLABS_MODEL_ID", "eleven_multilingual_v2"),
  },
  desktop: {
    enabled: bool("DESKTOP_ENABLED", true),
    dryRun: bool("DESKTOP_DRY_RUN", true),
    decisionProvider: str("DECISION_PROVIDER", "mock") as "mock" | "jev",
    typesafeKey: str("TYPESAFE_API_KEY"),
    typesafeBaseUrl: str("TYPESAFE_BASE_URL", "https://api.typesafe.ai"),
    jevModel: str("JEV_MODEL", "jev-latest"),
    minConfidence: num("JEV_MIN_CONFIDENCE", 0.7),
    jevTimeoutMs: num("JEV_TIMEOUT_MS", 2500),
    historyFile: str("ACTION_HISTORY_FILE", "data/action-history.jsonl"),
  },
};

export type ServerEnv = typeof env;

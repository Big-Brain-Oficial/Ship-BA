// Módulo D · Línea de abajo con los gestos posibles en cada pantalla (solo diálogo). Pura: se testea en Node.
import type { AppPhase } from "../contracts/index.ts";

export function gestureHint(phase: AppPhase, opts: { blinkPause: boolean }): string {
  switch (phase) {
    case "Listening":
      return opts.blinkPause ? "↑ ayuda urgente · parpadeo largo: pausar o seguir escuchando" : "↑ ayuda urgente";
    case "Generating":
      return "↑ cancelar";
    case "Selecting":
      return "← → elegir · ↑ otras";
    case "Confirming":
      return "← → cambiar · parpadeo largo: decir · ↑ atrás";
    case "Speaking":
      return "↑ callar";
    default:
      return "";
  }
}

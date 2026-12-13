// Módulo C · API pública del lado navegador. Lo del servidor está en providers/, adapters/, executor/ y routes.ts.
export { DESKTOP_CATALOG, findAction, type DesktopAction } from "./catalog.ts";
export { rankActions, type ActionHistoryEntry, type RankedAction } from "./choice-engine.ts";
export { HttpDesktopClient } from "./http-desktop-client.ts";

// Módulo D · API pública del núcleo.
export { Orchestrator, type OrchestratorDeps, type LogEntry, type Metrics } from "./orchestrator.ts";
export { reduce, initialState, visibleOptions, type AppMode, type CoreState, type CoreEvent, type Effect } from "./state-machine.ts";

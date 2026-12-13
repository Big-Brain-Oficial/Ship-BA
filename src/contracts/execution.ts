// CONTRATO CONGELADO. Productor: Módulo C (desktop-execution, corre en el servidor local).
// Consumidor: Módulo D (core) a través de HTTP + SSE (ver api.ts).

/** Lo que el core le manda al Módulo C después de una confirmación. */
export interface DesktopTask {
  taskId: string;
  intentId: string;
  actionId: string;
  goal: string;
  requestedAt: number;
}

export type ExecutionStatus =
  | "QUEUED"
  | "PLANNING"
  | "RUNNING"
  | "PAUSED"
  | "SUCCEEDED"
  | "FAILED"
  | "CANCELLED";

export const TERMINAL_STATUSES: readonly ExecutionStatus[] = ["SUCCEEDED", "FAILED", "CANCELLED"];

export type ExecutionErrorCode =
  | "DISABLED" // DESKTOP_ENABLED=false
  | "NOT_ALLOWED" // la acción no está en el catálogo
  | "LOW_CONFIDENCE" // Jev no está seguro: no se ejecuta
  | "UNSAFE" // el filtro de seguridad la rechazó
  | "PROVIDER_ERROR" // Jev o la red fallaron
  | "OS_ERROR" // el sistema operativo no pudo abrir la app
  | "TIMEOUT";

export interface ExecutionStep {
  index: number;
  total: number;
  /** Operación legible: "Abrir Spotify". */
  operation: string;
}

export interface ExecutionEvent {
  taskId: string;
  status: ExecutionStatus;
  /** 0 a 1. */
  progress: number;
  step?: ExecutionStep;
  message: string;
  result?: { verified: boolean; detail?: string };
  error?: { code: ExecutionErrorCode; message: string };
  /** Qué decidió Jev (o el mock) y con cuánta confianza. Para mostrar en la demo. */
  decision?: { provider: "jev" | "mock"; question: string; answer: string; confidence: number };
  timestamp: number;
}

/** Cliente que usa el core para hablar con el Módulo C. */
export interface DesktopClient {
  listOptions(limit: number): Promise<import("./intents.ts").IntentOption[]>;
  run(task: DesktopTask, onEvent: (event: ExecutionEvent) => void): Promise<void>;
  pause(taskId: string): Promise<void>;
  resume(taskId: string): Promise<void>;
  cancel(taskId: string): Promise<void>;
}

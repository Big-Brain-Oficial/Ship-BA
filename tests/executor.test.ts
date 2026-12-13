import { test } from "node:test";
import assert from "node:assert/strict";
import type { ExecutionEvent } from "../src/contracts/index.ts";
import { TaskExecutor } from "../src/modules/desktop-execution/executor/executor.ts";
import { DESKTOP_CATALOG } from "../src/modules/desktop-execution/catalog.ts";
import { MockDecisionProvider } from "../src/modules/desktop-execution/providers/mock-provider.ts";
import { DryRunDesktopAdapter } from "../src/modules/desktop-execution/adapters/desktop-adapter.ts";
import { InMemoryHistoryStore } from "../src/modules/desktop-execution/executor/history-store.ts";
import { waitFor } from "./helpers.ts";

function setup(opts: { confidence?: number; safe?: number; enabled?: boolean; stepDelayMs?: number } = {}) {
  const adapter = new DryRunDesktopAdapter("darwin");
  const history = new InMemoryHistoryStore();
  const executor = new TaskExecutor({
    catalog: DESKTOP_CATALOG,
    provider: new MockDecisionProvider({ confidence: opts.confidence, safe: opts.safe }),
    adapter,
    history,
    enabled: opts.enabled ?? true,
    minConfidence: 0.7,
    stepDelayMs: opts.stepDelayMs ?? 0,
  });
  return { executor, adapter, history };
}

function collect(executor: TaskExecutor, taskId: string): ExecutionEvent[] {
  const events: ExecutionEvent[] = [];
  executor.subscribe(taskId, (e) => events.push(e));
  return events;
}

const task = (actionId: string, taskId = "t1") => ({ taskId, intentId: "i1", actionId, goal: "Abrir la calculadora", requestedAt: Date.now() });

test("acción del catálogo: termina SUCCEEDED, verifica y queda en el historial", async () => {
  const { executor, adapter, history } = setup();
  executor.start(task("calculator"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.equal(adapter.opened.length, 1);
  assert.equal(events.at(-1)?.result?.verified, true);
  assert.ok(events.some((e) => e.decision?.question.includes("reversible")));
  assert.equal(history.entries[0]?.outcome, "SUCCEEDED");
});

test("objetivo sin id: el proveedor elige; con poca confianza no ejecuta", async () => {
  const { executor, adapter } = setup({ confidence: 0.4 });
  executor.start({ ...task("desconocida"), goal: "quiero ver videos en YouTube" });
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "FAILED");
  assert.equal(events.at(-1)?.error?.code, "LOW_CONFIDENCE");
  assert.equal(adapter.opened.length, 0);
});

test("el filtro de seguridad puede frenar la acción", async () => {
  const { executor, adapter } = setup({ safe: 0.2 });
  executor.start(task("whatsapp"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "FAILED");
  assert.equal(events.at(-1)?.error?.code, "UNSAFE");
  assert.equal(adapter.opened.length, 0);
});

test("módulo apagado: falla con DISABLED sin abrir nada", async () => {
  const { executor, adapter } = setup({ enabled: false });
  executor.start(task("music"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "FAILED");
  assert.equal(events.at(-1)?.error?.code, "DISABLED");
  assert.equal(adapter.opened.length, 0);
});

test("pausa y reanuda; cancelar corta entre pasos", async () => {
  const { executor, adapter } = setup({ stepDelayMs: 30 });
  executor.start(task("music", "t2"));
  const events = collect(executor, "t2");
  await waitFor(() => events.some((e) => e.status === "RUNNING"));
  assert.ok(executor.pause("t2"));
  await waitFor(() => events.at(-1)?.status === "PAUSED");
  assert.ok(executor.resume("t2"));
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");

  executor.start(task("youtube", "t3"));
  const ev3 = collect(executor, "t3");
  await waitFor(() => ev3.some((e) => e.status === "PLANNING"));
  executor.pause("t3");
  executor.cancel("t3");
  await waitFor(() => ev3.at(-1)?.status === "CANCELLED");
  assert.equal(adapter.opened.filter((o) => o.kind === "open_url" && o.url.includes("youtube")).length, 0);
});

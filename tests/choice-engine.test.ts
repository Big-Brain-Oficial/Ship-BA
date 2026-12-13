import { test } from "node:test";
import assert from "node:assert/strict";
import { rankActions, type ActionHistoryEntry } from "../src/modules/desktop-execution/choice-engine.ts";
import { DESKTOP_CATALOG } from "../src/modules/desktop-execution/catalog.ts";

const H = 3_600_000;
const NOW = new Date("2026-12-13T20:00:00").getTime();
const used = (actionId: string, hoursAgo: number, outcome: ActionHistoryEntry["outcome"] = "SUCCEEDED"): ActionHistoryEntry => ({
  actionId,
  at: NOW - hoursAgo * H,
  outcome,
});

test("sin historial manda la prioridad del catálogo", () => {
  const r = rankActions(DESKTOP_CATALOG, [], NOW);
  assert.equal(r[0]?.action.id, "whatsapp");
});

test("lo que se repite sube", () => {
  const history = [used("youtube", 3), used("youtube", 27), used("youtube", 51), used("youtube", 75)];
  const r = rankActions(DESKTOP_CATALOG, history, NOW);
  assert.equal(r[0]?.action.id, "youtube");
  assert.ok(r[0]?.reasons.some((x) => x.includes("4 veces")));
});

test("la hora del día cuenta: a las 20 sube lo que suele usar a las 20", () => {
  const history = [used("racing", 24), used("racing", 48), used("music", 30), used("music", 54)];
  const r = rankActions(DESKTOP_CATALOG, history, NOW);
  const racing = r.find((x) => x.action.id === "racing")!;
  assert.ok(racing.reasons.includes("suele usarla a esta hora"));
  assert.ok(r.findIndex((x) => x.action.id === "racing") < r.findIndex((x) => x.action.id === "music"));
});

test("una acción que falló hace poco baja", () => {
  const r = rankActions(DESKTOP_CATALOG, [used("whatsapp", 0.5, "FAILED")], NOW);
  assert.notEqual(r[0]?.action.id, "whatsapp");
});

test("Jev puede reordenar con su probabilidad", () => {
  const r = rankActions(DESKTOP_CATALOG, [], NOW, { jevProbabilities: { calculator: 0.95 } });
  assert.equal(r[0]?.action.id, "calculator");
});

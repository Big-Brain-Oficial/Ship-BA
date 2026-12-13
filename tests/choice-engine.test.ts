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

test("sin historial manda la prioridad del catálogo: primero lo que la persona completa sola", () => {
  const r = rankActions(DESKTOP_CATALOG, [], NOW);
  assert.equal(r[0]?.action.id, "music");
});

test("lo que se repite sube", () => {
  const history = [used("youtube", 3), used("youtube", 27), used("youtube", 51), used("youtube", 75)];
  const r = rankActions(DESKTOP_CATALOG, history, NOW);
  assert.equal(r[0]?.action.id, "youtube");
  assert.ok(r[0]?.reasons.some((x) => x.includes("4 veces")));
});

test("la hora del día cuenta: a las 20 sube lo que suele usar a las 20", () => {
  const history = [used("news", 24), used("news", 48), used("music", 30), used("music", 54)];
  const r = rankActions(DESKTOP_CATALOG, history, NOW);
  const news = r.find((x) => x.action.id === "news")!;
  assert.ok(news.reasons.includes("suele usarla a esta hora"));
  assert.ok(r.findIndex((x) => x.action.id === "news") < r.findIndex((x) => x.action.id === "music"));
});

test("una acción que falló hace poco baja", () => {
  const r = rankActions(DESKTOP_CATALOG, [used("music", 0.5, "FAILED")], NOW);
  assert.notEqual(r[0]?.action.id, "music");
});

test("Jev puede reordenar con su probabilidad", () => {
  const r = rankActions(DESKTOP_CATALOG, [], NOW, { jevProbabilities: { calculator: 0.95 } });
  assert.equal(r[0]?.action.id, "calculator");
});

// ---------- Acciones según el contexto (regla determinista, sin Jev) ----------

test("contexto: sin nada sonando, no se ofrecen los controles de música", () => {
  const ids = rankActions(DESKTOP_CATALOG, [], NOW).map((r) => r.action.id);
  assert.ok(!ids.some((id) => id.startsWith("media-")));
});

test("contexto: después de poner música, los controles aparecen primeros", () => {
  const ranked = rankActions(DESKTOP_CATALOG, [used("music", 0.2)], NOW, { mediaKeys: true });
  assert.ok(ranked[0]?.action.id.startsWith("media-"));
  assert.ok(ranked[0]?.reasons.includes("hay algo sonando"));
});

test("contexto: la música de hace más de 2 h ya no cuenta; una falla tampoco", () => {
  for (const h of [[used("music", 3)], [used("music", 0.1, "FAILED")]]) {
    const ids = rankActions(DESKTOP_CATALOG, h, NOW, { mediaKeys: true }).map((r) => r.action.id);
    assert.ok(!ids.some((id) => id.startsWith("media-")));
  }
});

test("contexto: si el sistema no puede mandar teclas multimedia (macOS/Linux), no se ofrecen aunque suene algo", () => {
  for (const opts of [{ mediaKeys: false }, {}]) {
    const ids = rankActions(DESKTOP_CATALOG, [used("music", 0.2)], NOW, opts).map((r) => r.action.id);
    assert.ok(!ids.some((id) => id.startsWith("media-")));
  }
});

// ---------- Opciones para la mirada: variantes de música con su objetivo ----------

import { toIntentOptions } from "../src/modules/desktop-execution/choice-engine.ts";

test("opciones: la música se ofrece como variantes con el mismo actionId y su objetivo", () => {
  const opts = toIntentOptions(rankActions(DESKTOP_CATALOG, [], NOW), "x", 4);
  assert.deepEqual(opts.slice(0, 2).map((o) => [o.label, o.payload]), [
    ["Música tranquila", { actionId: "music", goal: "Quiero escuchar algo tranquilo" }],
    ["Música con energía", { actionId: "music", goal: "Prefiero música más energética" }],
  ]);
  assert.equal(new Set(opts.map((o) => o.id)).size, opts.length);
  assert.equal(opts.length, 4);
});

test("opciones: una acción sin variantes sale como siempre", () => {
  const opts = toIntentOptions(rankActions(DESKTOP_CATALOG, [], NOW), "x", 8);
  const news = opts.find((o) => "actionId" in o.payload && o.payload.actionId === "news");
  assert.ok(news && news.label.startsWith("Noticias"));
});

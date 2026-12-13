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

// ---------- Refinamiento progresivo: limitar lo visible, no lo que se puede pedir ----------

import { refine, scoresFromDecision } from "../src/modules/desktop-execution/refinement.ts";

const ALBUMS = ["bariloche-2023", "bariloche-2019", "mar-del-plata-2024", "cumple-de-laura", "navidad"].map((id) => ({ id, label: id.replace(/-/g, " ") }));

test("refinar: Jev seguro y sin empate → decide solo", () => {
  const r = refine(ALBUMS, { "mar-del-plata-2024": 0.85, "bariloche-2023": 0.05 }, { minConfidence: 0.7 });
  assert.equal(r.kind, "decided");
  assert.ok(r.kind === "decided" && r.id === "mar-del-plata-2024");
});

test("refinar: dos viajes parecidos (empate) → no elige arbitrariamente, ofrece los 2", () => {
  const r = refine(ALBUMS, { "bariloche-2023": 0.46, "bariloche-2019": 0.44, navidad: 0.1 }, { minConfidence: 0.4 });
  assert.equal(r.kind, "ask");
  assert.ok(r.kind === "ask" && r.reason === "ambiguous");
  assert.deepEqual(r.kind === "ask" && r.options.map((o) => o.id), ["bariloche-2023", "bariloche-2019"]);
  assert.equal(r.kind === "ask" && r.remaining, 3);
});

test("refinar: poca confianza → pregunta con las 2 más probables", () => {
  const r = refine(ALBUMS, { navidad: 0.3, "cumple-de-laura": 0.25 }, { minConfidence: 0.7 });
  assert.ok(r.kind === "ask" && r.reason === "low_confidence");
  assert.deepEqual(r.kind === "ask" && r.options.map((o) => o.id), ["navidad", "cumple-de-laura"]);
});

test("refinar: 'otras' descarta lo mostrado en esta sesión y trae las siguientes", () => {
  const scores = { "bariloche-2023": 0.3, "bariloche-2019": 0.28, "mar-del-plata-2024": 0.2, "cumple-de-laura": 0.12, navidad: 0.1 };
  const r = refine(ALBUMS, scores, { minConfidence: 0.7, rejected: ["bariloche-2023", "bariloche-2019"] });
  assert.deepEqual(r.kind === "ask" && r.options.map((o) => o.id), ["mar-del-plata-2024", "cumple-de-laura"]);
  assert.equal(r.kind === "ask" && r.remaining, 1);
});

test("refinar: al descartar, lo que queda se renormaliza y puede alcanzar para decidir", () => {
  const r = refine(ALBUMS.slice(0, 3), { "bariloche-2023": 0.5, "bariloche-2019": 0.45, "mar-del-plata-2024": 0.05 }, { minConfidence: 0.7, rejected: ["bariloche-2023"] });
  assert.ok(r.kind === "decided" && r.id === "bariloche-2019");
});

test("refinar: si se descartó todo, lo dice (no inventa)", () => {
  assert.deepEqual(refine(ALBUMS.slice(0, 1), { "bariloche-2023": 1 }, { minConfidence: 0.7, rejected: ["bariloche-2023"] }), { kind: "none_left" });
});

test("refinar: sin probabilidades de Jev, reparte el resto entre las demás opciones", () => {
  assert.deepEqual(scoresFromDecision({ answer: "a", confidence: 0.6 }, ["a", "b", "c"]), { a: 0.6, b: 0.2, c: 0.2 });
  assert.deepEqual(scoresFromDecision({ answer: "a", confidence: 0.6, probabilities: { a: 0.6, b: 0.4 } }, ["a", "b"]), { a: 0.6, b: 0.4 });
});

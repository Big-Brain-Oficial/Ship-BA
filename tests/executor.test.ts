import { test } from "node:test";
import assert from "node:assert/strict";
import type { ExecutionEvent } from "../src/contracts/index.ts";
import { TaskExecutor } from "../src/modules/desktop-execution/executor/executor.ts";
import { DESKTOP_CATALOG, PHOTOS_ACTION, PHOTOS_ENABLED } from "../src/modules/desktop-execution/catalog.ts";
import { MockDecisionProvider } from "../src/modules/desktop-execution/providers/mock-provider.ts";
import { DryRunDesktopAdapter } from "../src/modules/desktop-execution/adapters/desktop-adapter.ts";
import { InMemoryHistoryStore } from "../src/modules/desktop-execution/executor/history-store.ts";
import { waitFor } from "./helpers.ts";
import type { ExecutorDeps } from "../src/modules/desktop-execution/executor/executor.ts";
import type { ChoiceDecision, DecisionProvider } from "../src/modules/desktop-execution/providers/decision-provider.ts";
import { buildMediaKeyCommand, buildOpenCommand, buildOpenFolderCommand, parseWindowTitles, resolveInside } from "../src/modules/desktop-execution/adapters/desktop-adapter.ts";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
    countdownStepMs: 0,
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

test("fuera del catálogo: NOT_ALLOWED, sin consultar al proveedor ni abrir otra cosa", async () => {
  let asked = 0;
  const count = <V>(v: V) => () => (asked++, Promise.resolve(v));
  const provider = new ScriptedProvider({ choose: count({ answer: "whatsapp", confidence: 0.99, probabilities: {} }), yesNo: count(0.99) });
  const { executor, adapter } = setupWith(provider);
  executor.start({ ...task("borrar todos los archivos"), goal: "borrar todos los archivos" });
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "FAILED");
  assert.equal(events.at(-1)?.error?.code, "NOT_ALLOWED");
  assert.equal(asked, 0);
  assert.equal(adapter.opened.length, 0);
});

test("cuenta regresiva: avisa 2 y 1 antes de abrir", async () => {
  const { executor, adapter } = setupWith(new ScriptedProvider(), { countdownStepMs: 20 });
  executor.start(task("youtube"));
  const openedAt: [string, number][] = [];
  executor.subscribe("t1", (e) => e.status === "RUNNING" && openedAt.push([e.message, adapter.opened.length]));
  await waitFor(() => executor.status("t1") === "SUCCEEDED");
  assert.deepEqual(openedAt.slice(0, 3), [["Abriendo en 2…", 0], ["Abriendo en 1…", 0], ["Abrir https://www.youtube.com", 0]]);
  assert.equal(adapter.opened.length, 1);
});

for (const n of [2, 1]) {
  test(`cancelar durante la cuenta ("Abriendo en ${n}…") no abre nada`, async () => {
    const { executor, adapter, history } = setupWith(new ScriptedProvider(), { countdownStepMs: 30 });
    executor.start(task("youtube"));
    const events = collect(executor, "t1");
    await waitFor(() => events.at(-1)?.message === `Abriendo en ${n}…`);
    assert.ok(executor.cancel("t1"));
    await waitFor(() => events.at(-1)?.status === "CANCELLED");
    assert.equal(adapter.opened.length, 0);
    assert.equal(history.entries[0]?.outcome, "CANCELLED");
  });
}

test("pausar durante la cuenta: no abre hasta reanudar", async () => {
  const { executor, adapter } = setupWith(new ScriptedProvider(), { countdownStepMs: 20 });
  executor.start(task("youtube"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.message === "Abriendo en 1…");
  assert.ok(executor.pause("t1"));
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(adapter.opened.length, 0);
  assert.ok(executor.resume("t1"));
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.equal(adapter.opened.length, 1);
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
  executor.start(task("youtube"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "FAILED");
  assert.equal(events.at(-1)?.error?.code, "DISABLED");
  assert.equal(adapter.opened.length, 0);
});

test("pausa y reanuda; cancelar corta entre pasos", async () => {
  const { executor, adapter } = setup({ stepDelayMs: 30 });
  executor.start(task("news", "t2"));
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

// ---------- Windows, verificación y endurecimiento (C2–C4) ----------


class ScriptedProvider implements DecisionProvider {
  readonly kind = "jev" as const;
  constructor(public o: { choose?: () => Promise<ChoiceDecision>; yesNo?: () => Promise<number> } = {}) {}
  choose(): Promise<ChoiceDecision> {
    return this.o.choose ? this.o.choose() : Promise.resolve({ answer: "music", confidence: 0.95, probabilities: {} });
  }
  yesNo(): Promise<number> {
    return this.o.yesNo ? this.o.yesNo() : Promise.resolve(0.97);
  }
}

function setupWith(provider: DecisionProvider, extra: Partial<ExecutorDeps> = {}, adapter = new DryRunDesktopAdapter("win32")) {
  const history = new InMemoryHistoryStore();
  const executor = new TaskExecutor({
    catalog: [...DESKTOP_CATALOG, PHOTOS_ACTION],
    provider,
    adapter,
    history,
    enabled: true,
    minConfidence: 0.7,
    stepDelayMs: 0,
    countdownStepMs: 0,
    verifyPollMs: 5,
    ...extra,
  });
  return { executor, adapter, history };
}

const deferred = <T>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
};

test("win32: la URL con & va entera por variable de entorno, nunca como argumento", () => {
  const url = "https://www.google.com/search?q=Racing+Club+noticias&tbm=nws";
  const cmd = buildOpenCommand({ kind: "open_url", url }, "win32");
  assert.equal(cmd.file, "powershell.exe");
  assert.equal(cmd.env?.SHIPBA_TARGET, url);
  assert.equal(cmd.env?.SHIPBA_KIND, "url");
  assert.equal(cmd.env?.SHIPBA_BROWSER, "chrome");
  assert.ok(cmd.args.every((a) => !a.includes(url)));
  assert.ok(cmd.args.at(-1)?.includes("--new-window"));
});

test("win32: app del catálogo por variable; navegador configurable", () => {
  const cmd = buildOpenCommand({ kind: "open_app", app: { win32: "calc" } }, "win32", { browser: "msedge" });
  assert.equal(cmd.env?.SHIPBA_KIND, "app");
  assert.equal(cmd.env?.SHIPBA_TARGET, "calc");
  assert.equal(cmd.env?.SHIPBA_BROWSER, "msedge");
});

test("abrir rechaza http, URLs con espacios o comillas y nombres de app raros", () => {
  assert.throws(() => buildOpenCommand({ kind: "open_url", url: "http://x.com" }, "win32"), /https/);
  assert.throws(() => buildOpenCommand({ kind: "open_url", url: "https://x.com/a b" }, "win32"), /no permitidos/);
  assert.throws(() => buildOpenCommand({ kind: "open_url", url: 'https://x.com/"' }, "win32"), /no permitidos/);
  assert.throws(() => buildOpenCommand({ kind: "open_app", app: { win32: "calc & del x" } }, "win32"), /no permitido/);
  assert.throws(() => buildOpenCommand({ kind: "open_app", app: { darwin: "Notes" } }, "win32"), /Sin aplicación/);
});

test("darwin y linux mantienen su comando de siempre", () => {
  assert.deepEqual(buildOpenCommand({ kind: "open_app", app: { darwin: "Notes" } }, "darwin"), { file: "open", args: ["-a", "Notes"] });
  assert.equal(buildOpenCommand({ kind: "open_url", url: "https://a.com" }, "linux").file, "xdg-open");
});

test("parseWindowTitles acepta lista, string suelto y vacío", () => {
  assert.deepEqual(parseWindowTitles('["Spotify - Google Chrome","Calculadora"]'), ["Spotify - Google Chrome", "Calculadora"]);
  assert.deepEqual(parseWindowTitles('"Bloc de notas"'), ["Bloc de notas"]);
  assert.deepEqual(parseWindowTitles(""), []);
});

test("URL: verifica que apareció una ventana nueva de YouTube", async () => {
  const { executor } = setupWith(new ScriptedProvider());
  executor.start(task("youtube"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  const result = events.at(-1)?.result;
  assert.equal(result?.verified, true);
  assert.match(result?.detail ?? "", /YouTube/);
});

test("URL: si no aparece una ventana nueva, verified es false (no se inventa)", async () => {
  class AlreadyOpen extends DryRunDesktopAdapter {
    override async windowTitles(): Promise<string[]> {
      return ["YouTube - Google Chrome"];
    }
  }
  const { executor } = setupWith(new ScriptedProvider(), { verifyTimeoutMs: 30 }, new AlreadyOpen("win32"));
  executor.start(task("youtube"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.equal(events.at(-1)?.result?.verified, false);
});

test("pausa durante PLANNING: no avanza ni abre nada hasta reanudar", async () => {
  const safe = deferred<number>();
  const { executor, adapter } = setupWith(new ScriptedProvider({ yesNo: () => safe.promise }));
  executor.start(task("youtube"));
  const events = collect(executor, "t1");
  await waitFor(() => events.some((e) => e.status === "PLANNING"));
  assert.ok(executor.pause("t1"));
  safe.resolve(0.97);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(events.at(-1)?.status, "PAUSED");
  assert.equal(adapter.opened.length, 0);
  assert.ok(executor.resume("t1"));
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.equal(adapter.opened.length, 1);
});

test("cancelar mientras Jev piensa: no abre nada", async () => {
  const safe = deferred<number>();
  const { executor, adapter } = setupWith(new ScriptedProvider({ yesNo: () => safe.promise }));
  executor.start(task("youtube"));
  const events = collect(executor, "t1");
  await waitFor(() => events.some((e) => e.status === "PLANNING"));
  assert.ok(executor.cancel("t1"));
  safe.resolve(0.97);
  await waitFor(() => events.at(-1)?.status === "CANCELLED");
  assert.equal(adapter.opened.length, 0);
});

test("Jev no responde y la acción es del catálogo: se ejecuta igual y se avisa", async () => {
  const { executor, adapter } = setupWith(new ScriptedProvider({ yesNo: () => Promise.reject(new Error("HTTP 503")) }));
  executor.start(task("youtube"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.equal(adapter.opened.length, 1);
  assert.ok(events.some((e) => e.message.includes("Jev no respondió")));
  assert.ok(!events.some((e) => e.decision?.question.includes("reversible")));
});

test("límite de tiempo: si Jev se cuelga, TIMEOUT sin abrir nada", async () => {
  const { executor, adapter, history } = setupWith(new ScriptedProvider({ yesNo: () => new Promise<number>(() => {}) }), { maxTaskMs: 40 });
  executor.start(task("youtube"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "FAILED");
  assert.equal(events.at(-1)?.error?.code, "TIMEOUT");
  assert.equal(adapter.opened.length, 0);
  assert.equal(history.entries[0]?.outcome, "FAILED");
});

test("las pausas no consumen el límite de tiempo (cara tapada un rato)", async () => {
  const { executor } = setupWith(new ScriptedProvider(), { maxTaskMs: 80, stepDelayMs: 10 });
  executor.start(task("youtube"));
  const events = collect(executor, "t1");
  await waitFor(() => events.some((e) => e.status === "RUNNING"));
  executor.pause("t1");
  await new Promise((r) => setTimeout(r, 150));
  executor.resume("t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
});

test("la foto de ventanas 'antes' termina antes de abrir (si no, la ventana nueva contaría como vieja)", async () => {
  // Simula la lectura real: tarda y devuelve las ventanas que existen al TERMINAR.
  class SlowSnapshot extends DryRunDesktopAdapter {
    calls = 0;
    override async windowTitles(): Promise<string[]> {
      if (this.calls++ === 0) await new Promise((r) => setTimeout(r, 40));
      return super.windowTitles();
    }
  }
  const { executor } = setupWith(new ScriptedProvider(), { verifyTimeoutMs: 100 }, new SlowSnapshot("win32"));
  executor.start(task("youtube"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.equal(events.at(-1)?.result?.verified, true);
});

// ---------- Capa 1: "Ver fotos" (observar → Jev elige → validar → abrir → verificar) ----------

function albumsRoot(names = ["bariloche-2023", "mar-del-plata-2024", "cumple-de-laura"]): string {
  const base = mkdtempSync(join(tmpdir(), "albums-"));
  for (const n of names) mkdirSync(join(base, "data", "demo-fotos", n), { recursive: true });
  return base;
}
const photosTask = (goal: string) => ({ taskId: "p1", intentId: "i1", actionId: "photos", goal, requestedAt: Date.now() });
const pickAlbum = (answer: string, confidence = 0.92) => () => Promise.resolve({ answer, confidence, probabilities: {} });

test("fotos: Jev elige el álbum entre los observados, se abre y se verifica por la ventana", async () => {
  const adapter = new DryRunDesktopAdapter("win32", { filesRoot: albumsRoot() });
  let seenCriteria: string[] = [];
  const provider = new ScriptedProvider({ choose: pickAlbum("mar-del-plata-2024") });
  const origChoose = provider.choose.bind(provider);
  provider.choose = (...args: unknown[]) => {
    seenCriteria = Object.keys(args[2] as Record<string, string>);
    return origChoose();
  };
  const { executor, history } = setupWith(provider, {}, adapter);
  executor.start(photosTask("Ver las fotos del viaje a Mar del Plata"));
  const events = collect(executor, "p1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.deepEqual(seenCriteria, ["bariloche-2023", "cumple-de-laura", "mar-del-plata-2024"]);
  assert.deepEqual(adapter.openedFolders, ["mar-del-plata-2024"]);
  const decisions = events.filter((e) => e.decision).map((e) => e.decision!.question);
  assert.equal(decisions.length, 2, "álbum + seguridad");
  assert.ok(events.some((e) => e.decision?.answer === "mar del plata 2024"));
  assert.equal(events.at(-1)?.result?.verified, true);
  assert.equal(history.entries[0]?.actionId, "photos");
});

test("fotos: si Jev responde algo que no está entre los álbumes, NOT_ALLOWED sin abrir", async () => {
  const adapter = new DryRunDesktopAdapter("win32", { filesRoot: albumsRoot() });
  const { executor } = setupWith(new ScriptedProvider({ choose: pickAlbum("../../Windows") }), {}, adapter);
  executor.start(photosTask("fotos"));
  const events = collect(executor, "p1");
  await waitFor(() => events.at(-1)?.status === "FAILED");
  assert.equal(events.at(-1)?.error?.code, "NOT_ALLOWED");
  assert.equal(adapter.openedFolders.length, 0);
});

test("fotos: con poca confianza no adivina: abre la carpeta con todos los álbumes", async () => {
  const adapter = new DryRunDesktopAdapter("win32", { filesRoot: albumsRoot() });
  const { executor } = setupWith(new ScriptedProvider({ choose: pickAlbum("bariloche-2023", 0.4) }), {}, adapter);
  executor.start(photosTask("Ver las fotos de un viaje o de la familia"));
  const events = collect(executor, "p1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.deepEqual(adapter.openedFolders, ["demo-fotos"]);
  assert.ok(events.some((e) => e.message.includes("No estoy seguro")));
  assert.equal(events.at(-1)?.result?.verified, true);
});

test("fotos: si Jev no responde, falla con PROVIDER_ERROR (no hay a quién preguntarle qué álbum)", async () => {
  const adapter = new DryRunDesktopAdapter("win32", { filesRoot: albumsRoot() });
  const { executor } = setupWith(new ScriptedProvider({ choose: () => Promise.reject(new Error("HTTP 503")) }), {}, adapter);
  executor.start(photosTask("fotos de Bariloche"));
  const events = collect(executor, "p1");
  await waitFor(() => events.at(-1)?.status === "FAILED");
  assert.equal(events.at(-1)?.error?.code, "PROVIDER_ERROR");
  assert.equal(adapter.openedFolders.length, 0);
});

test("fotos: si Jev eligió el álbum y después no responde la seguridad, falla", async () => {
  const adapter = new DryRunDesktopAdapter("win32", { filesRoot: albumsRoot() });
  const provider = new ScriptedProvider({ choose: pickAlbum("bariloche-2023"), yesNo: () => Promise.reject(new Error("HTTP 503")) });
  const { executor } = setupWith(provider, {}, adapter);
  executor.start(photosTask("fotos de Bariloche"));
  const events = collect(executor, "p1");
  await waitFor(() => events.at(-1)?.status === "FAILED");
  assert.equal(events.at(-1)?.error?.code, "PROVIDER_ERROR");
  assert.equal(adapter.openedFolders.length, 0);
});

test("fotos: sin álbumes falla claro", async () => {
  const adapter = new DryRunDesktopAdapter("win32", { filesRoot: albumsRoot([]) });
  const { executor } = setupWith(new ScriptedProvider({ choose: pickAlbum("x") }), {}, adapter);
  executor.start(photosTask("fotos"));
  const events = collect(executor, "p1");
  await waitFor(() => events.at(-1)?.status === "FAILED");
  assert.equal(events.at(-1)?.error?.code, "OS_ERROR");
});

test("resolveInside: solo deja rutas dentro de la carpeta permitida", () => {
  const base = albumsRoot();
  assert.ok(resolveInside(base, "data/demo-fotos", "bariloche-2023").endsWith("bariloche-2023"));
  assert.throws(() => resolveInside(base, "data/demo-fotos", ".."), /no permitido/);
  assert.throws(() => resolveInside(base, "data/demo-fotos", "a/b"), /no permitido/);
  assert.throws(() => resolveInside(base, "data/demo-fotos", "..\\x"), /no permitido/);
  assert.throws(() => resolveInside(base, "../afuera"), /fuera/);
  assert.throws(() => resolveInside(base, "/etc"), /relativa|fuera/);
  if (process.platform === "win32") assert.throws(() => resolveInside(base, "C:/Windows"), /relativa|fuera/);
});

test("win32: abrir carpeta pasa la ruta por variable de entorno", () => {
  const cmd = buildOpenFolderCommand("C:\\repo\\data\\demo-fotos\\mar del plata", "win32");
  assert.equal(cmd.file, "powershell.exe");
  assert.equal(cmd.env?.SHIPBA_KIND, "path");
  assert.equal(cmd.env?.SHIPBA_TARGET, "C:\\repo\\data\\demo-fotos\\mar del plata");
  assert.ok(cmd.args.every((a) => !a.includes("mar del plata")));
});

test("\"Ver fotos\" solo está en el catálogo si se prende su flag", () => {
  assert.equal(DESKTOP_CATALOG.some((a) => a.id === "photos"), PHOTOS_ENABLED);
});

test("el repo trae los álbumes de demo que usa el catálogo", async () => {
  const folders = await new DryRunDesktopAdapter("win32").listFolders("data/demo-fotos");
  assert.ok(folders.includes("mar-del-plata-2024") && folders.includes("bariloche-2023"));
});

test("sin lectura de ventanas (macOS/Linux) la URL no espera: termina como antes", async () => {
  class NoWindows extends DryRunDesktopAdapter {
    override readonly canReadWindows = false;
  }
  const { executor } = setupWith(new ScriptedProvider(), { verifyTimeoutMs: 5_000 }, new NoWindows("darwin"));
  const t0 = Date.now();
  executor.start(task("youtube"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.ok(Date.now() - t0 < 1_000, "no espera el timeout de verificación");
  assert.equal(events.at(-1)?.result?.verified, true);
});

// ---------- Control multimedia (se completa con la mirada, sin mouse) ----------

test("multimedia: manda la tecla sin consultar a Jev (regla: es reversible)", async () => {
  const provider = new ScriptedProvider({
    choose: () => Promise.reject(new Error("no debería llamarse")),
    yesNo: () => Promise.reject(new Error("no debería llamarse")),
  });
  const { executor, adapter, history } = setupWith(provider);
  executor.start(task("media-pause"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.deepEqual(adapter.pressedKeys, ["play_pause"]);
  assert.ok(!events.some((e) => e.decision));
  assert.ok(events.some((e) => e.message.includes("no necesita a Jev")));
  assert.equal(events.at(-1)?.result?.verified, false);
  assert.equal(history.entries[0]?.actionId, "media-pause");
});

test("multimedia: el código de tecla viaja por variable de entorno; fuera de Windows no se ofrece", () => {
  const cmd = buildMediaKeyCommand("volume_down", "win32");
  assert.equal(cmd.file, "powershell.exe");
  assert.equal(cmd.env?.SHIPBA_VK, String(0xae));
  assert.throws(() => buildMediaKeyCommand("next", "darwin"), /solo en Windows/);
  assert.throws(() => buildMediaKeyCommand("format_c" as never, "win32"), /no permitida/);
});

test("multimedia: el dry-run en macOS falla igual que el real (no esconde el error)", async () => {
  const { executor, adapter } = setupWith(new ScriptedProvider(), {}, new DryRunDesktopAdapter("darwin"));
  assert.equal(adapter.canPressMediaKeys, false);
  executor.start(task("media-next"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "FAILED");
  assert.equal(events.at(-1)?.error?.code, "OS_ERROR");
  assert.equal(adapter.pressedKeys.length, 0);
});

// ---------- Perfil configurable (data/desktop-profile.json) ----------

import { buildCatalog, DEFAULT_PROFILE } from "../src/modules/desktop-execution/catalog.ts";
import { loadDesktopProfile, parseDesktopProfile, PROFILE_FILE } from "../src/modules/desktop-execution/profile.ts";

test("perfil: el del repo es válido; el tema de noticias sale de ahí y no del código", () => {
  const { warnings } = parseDesktopProfile(JSON.parse(require_json(PROFILE_FILE)));
  assert.deepEqual(warnings, []);
  const ids = buildCatalog(loadDesktopProfile()).map((a) => a.id);
  assert.ok(!ids.includes("racing"));
  assert.equal(ids[0], "music");
  assert.equal(buildCatalog(loadDesktopProfile()).find((a) => a.id === "news")?.label, "Noticias: Racing Club");
  assert.equal(DEFAULT_PROFILE.news.topic, "noticias de hoy");
});

test("perfil: lo inválido cae al valor de demostración con aviso (rutas fuera de data/, '..', temas raros)", () => {
  const { profile, warnings } = parseDesktopProfile({
    photos: { enabled: "sí", root: "C:/Users" },
    music: { root: "data/../secreto", playlist: "../x.m3u" },
    news: { topic: "x' OR 1=1" },
    launchers: { whatsapp: 1 },
  });
  assert.equal(profile.photos.root, DEFAULT_PROFILE.photos.root);
  assert.equal(profile.photos.enabled, DEFAULT_PROFILE.photos.enabled);
  assert.equal(profile.music.root, DEFAULT_PROFILE.music.root);
  assert.equal(profile.music.playlist, DEFAULT_PROFILE.music.playlist);
  assert.equal(profile.news.topic, DEFAULT_PROFILE.news.topic);
  assert.equal(profile.launchers.whatsapp, true);
  assert.equal(warnings.length, 6);
});

test("perfil: personaliza tema, carpetas y lanzadores sin tocar código", () => {
  const { profile, warnings } = parseDesktopProfile({
    photos: { enabled: true, root: "data/mis-fotos" },
    news: { topic: "el clima en Córdoba" },
    launchers: { whatsapp: false, calculator: false },
  });
  assert.deepEqual(warnings, []);
  const catalog = buildCatalog(profile);
  const ids = catalog.map((a) => a.id);
  assert.ok(!ids.includes("whatsapp") && !ids.includes("calculator"));
  const photos = catalog.find((a) => a.id === "photos");
  assert.ok(photos && photos.op.kind === "pick_folder" && photos.op.root === "data/mis-fotos");
  const news = catalog.find((a) => a.id === "news")!;
  assert.equal(news.label, "Noticias: el clima en Córdoba");
  assert.ok(news.op.kind === "open_url" && news.op.url.includes(encodeURIComponent("el clima en Córdoba")));
  assert.doesNotThrow(() => buildOpenCommand(news.op, "win32"));
});

test("perfil: sin archivo usa el de demostración", () => {
  assert.deepEqual(loadDesktopProfile(join(tmpdir(), "no-existe-perfil.json")), DEFAULT_PROFILE);
});

test("catálogo: las capacidades que la persona completa sola están marcadas", () => {
  const completes = DESKTOP_CATALOG.filter((a) => a.completes).map((a) => a.id);
  assert.ok(completes.includes("media-pause") && completes.includes("media-volume-down"));
  assert.ok(!completes.includes("whatsapp") && !completes.includes("calculator"));
});

function require_json(file: string): string {
  return readFileSync(file, "utf8");
}

// ---------- Música local de punta a punta (sin Spotify, sin clics) ----------

test("música: reproduce la playlist del perfil, comprueba que suena y vuelve al comunicador", async () => {
  const { executor, adapter } = setupWith(new ScriptedProvider(), { countdownStepMs: 0 });
  executor.start({ ...task("music"), goal: "Escuchar música" });
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.deepEqual(adapter.played, ["lista.m3u"]);
  assert.deepEqual(adapter.focused, ["Hablar con los ojos"]);
  assert.equal(events.at(-1)?.result?.verified, true);
  assert.match(events.at(-1)?.result?.detail ?? "", /Sonando/);
  assert.ok(events.some((e) => e.step?.operation === "Volver al comunicador"));
});

test("música: abrir el reproductor no es reproducir; si no suena, verified false", async () => {
  class Silent extends DryRunDesktopAdapter {
    override async mediaState() {
      return { status: "Stopped", title: "" };
    }
  }
  const { executor } = setupWith(new ScriptedProvider(), { countdownStepMs: 0, verifyTimeoutMs: 30 }, new Silent("win32"));
  executor.start({ ...task("music"), goal: "Escuchar música" });
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.equal(events.at(-1)?.result?.verified, false);
  assert.match(events.at(-1)?.result?.detail ?? "", /Stopped/);
});

test("música: pausar y reanudar se verifican por el cambio de estado, sin Jev", async () => {
  const { executor, adapter } = setupWith(new ScriptedProvider({ yesNo: () => Promise.reject(new Error("no")) }), { countdownStepMs: 0 });
  adapter.simulatedMedia = { status: "Playing", title: "x" };
  executor.start(task("media-pause", "a"));
  const a = collect(executor, "a");
  await waitFor(() => a.at(-1)?.status === "SUCCEEDED");
  assert.deepEqual(a.at(-1)?.result, { verified: true, detail: "En pausa" });
  executor.start(task("media-pause", "b"));
  const b = collect(executor, "b");
  await waitFor(() => b.at(-1)?.status === "SUCCEEDED");
  assert.deepEqual(b.at(-1)?.result, { verified: true, detail: "Sonando de nuevo" });
});

test("música: solo .m3u, .mp3 y .wav; un .bat o .exe no se abre ni desde el perfil ni desde el adaptador", async () => {
  for (const ok of ["lista.m3u", "tema.mp3", "Tema 1.WAV"]) {
    const { profile, warnings } = parseDesktopProfile({ music: { playlist: ok } });
    assert.equal(profile.music.playlist, ok);
    assert.deepEqual(warnings, []);
    await new DryRunDesktopAdapter("win32").playMedia("data/demo-musica", ok);
  }
  for (const bad of ["x.bat", "x.exe", "x.mp3.lnk", "lista", ".mp3", "lista.m3u\n"]) {
    const { profile, warnings } = parseDesktopProfile({ music: { playlist: bad } });
    assert.equal(profile.music.playlist, DEFAULT_PROFILE.music.playlist, bad);
    assert.equal(warnings.length, 1);
    const adapter = new DryRunDesktopAdapter("win32");
    await assert.rejects(() => adapter.playMedia("data/demo-musica", bad), /no permitido/);
    assert.deepEqual(adapter.played, []);
  }
});

test("música: el archivo del perfil no puede salir de su carpeta", async () => {
  const adapter = new DryRunDesktopAdapter("win32");
  await assert.rejects(() => adapter.playMedia("data/demo-musica", "../../.env"), /no permitido/);
});

test("música: si ya sonaba otra cosa (un video), no cuenta como éxito", async () => {
  class OtherPlaying extends DryRunDesktopAdapter {
    override async mediaState() {
      return { status: "Playing", title: "Un video de YouTube" };
    }
  }
  const { executor } = setupWith(new ScriptedProvider(), { countdownStepMs: 0, verifyTimeoutMs: 30 }, new OtherPlaying("win32"));
  executor.start({ ...task("music"), goal: "Escuchar música" });
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.equal(events.at(-1)?.result?.verified, false);
  assert.match(events.at(-1)?.result?.detail ?? "", /no se pudo confirmar/);
});

test("música: reconoce las pistas de la carpeta del perfil por su nombre", async () => {
  const tracks = await new DryRunDesktopAdapter("win32").listTracks("data/demo-musica");
  assert.ok(tracks.includes("01-melodia-tranquila") && tracks.length === 3);
});

test("música: un MP3 con etiqueta (título distinto del archivo) que empieza a sonar sí cuenta", async () => {
  class Tagged extends DryRunDesktopAdapter {
    private started = false;
    override async playMedia(root: string, file: string) {
      await super.playMedia(root, file);
      this.started = true;
    }
    override async mediaState() {
      return this.started ? { status: "Playing", title: "Canción con etiqueta" } : null;
    }
  }
  const { executor } = setupWith(new ScriptedProvider(), { countdownStepMs: 0, verifyTimeoutMs: 30 }, new Tagged("win32"));
  executor.start({ ...task("music"), goal: "Escuchar música" });
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.equal(events.at(-1)?.result?.verified, true);
  assert.match(events.at(-1)?.result?.detail ?? "", /Canción con etiqueta/);
});

// ---------- Selección semántica de música con Jev ----------

import { mergeTrackInfo } from "../src/modules/desktop-execution/media-library.ts";

const musicGoal = (goal: string) => ({ ...task("music"), goal });
const answer = (id: string, confidence: number, probabilities: Record<string, number> = {}) => () =>
  Promise.resolve({ answer: id, confidence, probabilities });

test("música (Jev): 'algo tranquilo' → Jev elige entre las pistas reales y suena ESA", async () => {
  let criteria: Record<string, string> = {};
  const provider = new ScriptedProvider();
  provider.choose = ((_s: unknown, _q: string, c: Record<string, string>) => {
    criteria = c;
    return answer("01-melodia-tranquila.wav", 0.88, { "01-melodia-tranquila.wav": 0.88, "03-paseo-lento.wav": 0.08, "02-ritmo-alegre.wav": 0.04 })();
  }) as typeof provider.choose;
  const { executor, adapter } = setupWith(provider, { countdownStepMs: 0 });
  executor.start(musicGoal("Quiero escuchar algo tranquilo"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.deepEqual(Object.keys(criteria), ["01-melodia-tranquila.wav", "02-ritmo-alegre.wav", "03-paseo-lento.wav"]);
  assert.match(criteria["02-ritmo-alegre.wav"] ?? "", /energ/);
  assert.deepEqual(adapter.played, ["01-melodia-tranquila.wav"]);
  assert.ok(events.some((e) => e.decision?.answer === "Melodía tranquila" && e.decision.provider === "jev"));
  assert.equal(events.at(-1)?.result?.verified, true);
  assert.match(events.at(-1)?.result?.detail ?? "", /elegida por Jev: Melodía tranquila/);
});

test("música (Jev): si duda entre dos, no elige al azar: suena la lista completa y lo dice", async () => {
  const choose = answer("01-melodia-tranquila.wav", 0.48, { "01-melodia-tranquila.wav": 0.48, "03-paseo-lento.wav": 0.44 });
  const { executor, adapter } = setupWith(new ScriptedProvider({ choose }), { countdownStepMs: 0 });
  executor.start(musicGoal("Quiero algo para un momento tranquilo"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.deepEqual(adapter.played, ["lista.m3u"]);
  assert.ok(events.some((e) => e.message.includes("no distinguió") && e.message.includes("Paseo lento")));
});

test("música (Jev): si Jev no responde, solo la acción confirmada (lista completa), avisado", async () => {
  const { executor, adapter } = setupWith(new ScriptedProvider({ choose: () => Promise.reject(new Error("HTTP 503")) }), { countdownStepMs: 0 });
  executor.start(musicGoal("Prefiero música más energética"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.deepEqual(adapter.played, ["lista.m3u"]);
  assert.ok(events.some((e) => e.message.includes("Jev no respondió")));
  assert.ok(!events.some((e) => e.decision?.question.includes("música")));
});

test("música (Jev): un archivo inventado por el modelo nunca se ejecuta", async () => {
  const { executor, adapter } = setupWith(new ScriptedProvider({ choose: answer("..\\..\\virus.bat", 0.99) }), { countdownStepMs: 0 });
  executor.start(musicGoal("algo tranquilo"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "FAILED");
  assert.equal(events.at(-1)?.error?.code, "NOT_ALLOWED");
  assert.equal(adapter.played.length, 0);
});

test("música (Jev): la seguridad la da la regla (archivo observado); la decisión visible es la pista elegida", async () => {
  const provider = new ScriptedProvider({ choose: answer("02-ritmo-alegre.wav", 0.9, { "02-ritmo-alegre.wav": 0.9 }), yesNo: () => Promise.reject(new Error("no debería consultarse")) });
  const { executor, adapter } = setupWith(provider, { countdownStepMs: 0 });
  executor.start(musicGoal("Prefiero música más energética"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.deepEqual(adapter.played, ["02-ritmo-alegre.wav"]);
  const decisions = events.filter((e) => e.decision);
  assert.equal(decisions.length, 1);
  assert.equal(decisions[0]?.decision?.answer, "Ritmo alegre");
});

test("música: el objetivo genérico de la acción no consulta a Jev (regla: suena la lista)", async () => {
  const { executor, adapter } = setupWith(new ScriptedProvider({ choose: () => Promise.reject(new Error("no debería llamarse")) }), { countdownStepMs: 0 });
  executor.start(musicGoal("Escuchar música"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.deepEqual(adapter.played, ["lista.m3u"]);
  assert.ok(!events.some((e) => e.decision), "sin decisiones de Jev");
});

test("pistas: los candidatos son los archivos reales; la descripción no inventa pistas", () => {
  const tracks = mergeTrackInfo(["b-otra.mp3", "01-melodia-tranquila.wav", "notas.txt", "x.bat", "lista.m3u"], {
    tracks: [{ file: "01-melodia-tranquila.wav", title: "Melodía tranquila", description: "suave" }, { file: "no-existe.wav", title: "Fantasma" }],
  });
  assert.deepEqual(tracks.map((t) => [t.id, t.title, t.description]), [
    ["01-melodia-tranquila.wav", "Melodía tranquila", "suave"],
    ["b-otra.mp3", "b otra", "b otra"],
  ]);
});

test("pistas: las de demo del repo tienen título y descripción", async () => {
  const tracks = await new DryRunDesktopAdapter("win32").listTrackInfo("data/demo-musica");
  assert.equal(tracks.length, 3);
  assert.ok(tracks.every((t) => t.description.length > 20));
});

test("música (Jev): empate en las probabilidades aunque la confianza sea alta → lista completa", async () => {
  const choose = answer("01-melodia-tranquila.wav", 0.9, { "01-melodia-tranquila.wav": 0.34, "02-ritmo-alegre.wav": 0.33, "03-paseo-lento.wav": 0.33 });
  const { executor, adapter } = setupWith(new ScriptedProvider({ choose }), { countdownStepMs: 0 });
  executor.start(musicGoal("ponete algo"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.deepEqual(adapter.played, ["lista.m3u"]);
});

test("música: con el mock, el resultado no dice 'Jev' (no se le atribuye lo simulado)", async () => {
  const { executor } = setupWith(new MockDecisionProvider(), { countdownStepMs: 0 });
  executor.start(musicGoal("Quiero escuchar algo tranquilo"));
  const events = collect(executor, "t1");
  await waitFor(() => events.at(-1)?.status === "SUCCEEDED");
  assert.match(events.at(-1)?.result?.detail ?? "", /elegida por el mock: Melodía tranquila/);
  assert.ok(events.every((e) => !/Jev (eligió|no )/.test(e.message)));
});

// Módulo C · SOLO SERVIDOR · Rutas HTTP + SSE. Dueño: Integrante 3.
// Contrato: src/contracts/api.ts.

import type { ActionOptionsResponse, CreateTaskRequest, ExecutionEvent, IntentOption } from "../../contracts/index.ts";
import { TERMINAL_STATUSES } from "../../contracts/index.ts";
import { HttpError, readJson, sendJson, type Route } from "../../../server/http.ts";
import type { ServerEnv } from "../../../server/env.ts";
import { buildCatalog } from "./catalog.ts";
import { loadDesktopProfile } from "./profile.ts";
import { createReadStream } from "node:fs";
import { REPO_ROOT } from "./adapters/desktop-adapter.ts";
import { humanize, listAlbums, listPhotos, NotFound, photoFile } from "./photo-library.ts";
import { refine, scoresFromDecision } from "./refinement.ts";
import { availableActions, rankActions } from "./choice-engine.ts";
import type { DecisionProvider } from "./providers/decision-provider.ts";
import { JevDecisionProvider } from "./providers/jev-provider.ts";
import { MockDecisionProvider } from "./providers/mock-provider.ts";
import { DryRunDesktopAdapter, NodeDesktopAdapter } from "./adapters/desktop-adapter.ts";
import { JsonlHistoryStore } from "./executor/history-store.ts";
import { TaskExecutor } from "./executor/executor.ts";

export function createDesktopModule(env: ServerEnv) {
  const e = env.desktop;
  let provider: DecisionProvider;
  try {
    provider =
      e.decisionProvider === "jev"
        ? new JevDecisionProvider({ apiKey: e.typesafeKey, baseUrl: e.typesafeBaseUrl, model: e.jevModel, timeoutMs: e.jevTimeoutMs })
        : new MockDecisionProvider();
  } catch (err) {
    console.warn("[desktop] Jev no configurado, uso mock:", (err as Error).message);
    provider = new MockDecisionProvider();
  }
  // DESKTOP_BROWSER se lee acá con default (ThinkPad.mjs arma su propio cfg y no lo pasa).
  const adapter = e.dryRun ? new DryRunDesktopAdapter() : new NodeDesktopAdapter(process.platform, { browser: process.env.DESKTOP_BROWSER || "chrome" });
  const history = new JsonlHistoryStore(e.historyFile);
  // Catálogo según el perfil (data/desktop-profile.json); sin perfil, el de demostración.
  const profile = loadDesktopProfile();
  const catalog = buildCatalog(profile);
  const photosRoot = profile.photos.root;
  const notFound = (err: unknown): never => {
    if (err instanceof NotFound) throw new HttpError(404, err.message);
    throw err;
  };
  const executor = new TaskExecutor({
    catalog,
    provider,
    adapter,
    history,
    enabled: e.enabled,
    minConfidence: e.minConfidence,
    stepDelayMs: 450,
  });

  const routes: Route[] = [
    {
      method: "GET",
      path: "/api/actions/options",
      handler: async (_req, res, _p, url) => {
        const limit = Math.max(1, Math.min(8, Number(url.searchParams.get("limit") ?? 4)));
        const now = Date.now();
        let jevProbabilities: Record<string, number> | undefined;
        if (provider.kind === "jev") {
          // Jev ordena según el contexto; si falla, el motor sigue solo con el historial.
          try {
            const recent = history.read().slice(-5).map((h) => h.actionId);
            const d = await provider.choose(
              { hora: new Date(now).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }), ultimas_acciones: recent },
              "¿Qué es más probable que la persona quiera hacer ahora en la computadora?",
              Object.fromEntries(availableActions(catalog, history.read(), now, { mediaKeys: adapter.canPressMediaKeys }).map((a) => [a.id, a.goal])),
            );
            jevProbabilities = d.probabilities;
          } catch (err) {
            console.warn("[actions] Jev no respondió, ranking solo por historial:", (err as Error).message);
          }
        }
        const ranked = rankActions(catalog, history.read(), now, { jevProbabilities, mediaKeys: adapter.canPressMediaKeys }).slice(0, limit);
        const options: IntentOption[] = ranked.map((r) => ({
          id: `act-${r.action.id}-${now.toString(36)}`,
          kind: "DESKTOP_ACTION",
          label: r.action.label,
          source: "choice_engine",
          score: r.score,
          payload: { actionId: r.action.id, goal: r.action.goal },
        }));
        const body: ActionOptionsResponse = {
          options,
          ranking: ranked.map((r) => ({ actionId: r.action.id, score: r.score, reasons: r.reasons })),
        };
        sendJson(res, 200, body);
      },
    },
    {
      method: "POST",
      path: "/api/desktop/tasks",
      handler: async (req, res) => {
        const task = await readJson<CreateTaskRequest>(req);
        if (!task.taskId || !task.actionId) throw new HttpError(400, "taskId y actionId son obligatorios");
        executor.start(task);
        sendJson(res, 202, { taskId: task.taskId });
      },
    },
    {
      method: "GET",
      path: "/api/desktop/tasks/:id/events",
      handler: (req, res, params) => {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
        const unsubscribe = executor.subscribe(params.id!, (ev: ExecutionEvent) => {
          res.write(`data: ${JSON.stringify(ev)}\n\n`);
          if (TERMINAL_STATUSES.includes(ev.status)) setTimeout(() => res.end(), 50);
        });
        req.on("close", unsubscribe);
      },
    },
    // ---- Visor de fotos (solo lectura, por id; ver docs/JEV.md) ----
    {
      method: "GET",
      path: "/api/desktop/albums",
      handler: async (_req, res) => sendJson(res, 200, { albums: await listAlbums(REPO_ROOT, photosRoot) }),
    },
    {
      method: "GET",
      path: "/api/desktop/albums/:album/photos",
      handler: async (_req, res, params) => {
        const photos = await listPhotos(REPO_ROOT, photosRoot, params.album!).catch(notFound);
        sendJson(res, 200, { albumId: params.album, photos });
      },
    },
    {
      method: "GET",
      path: "/api/desktop/albums/:album/photos/:photo",
      handler: async (_req, res, params) => {
        const f = await photoFile(REPO_ROOT, photosRoot, params.album!, params.photo!).catch(notFound);
        res.writeHead(200, { "Content-Type": f.contentType, "Cache-Control": "private, max-age=300" });
        createReadStream(f.path).pipe(res);
      },
    },
    {
      // Refinamiento: "otras" manda los álbumes ya descartados en esta sesión y recibe los 2 siguientes.
      method: "POST",
      path: "/api/desktop/refine/albums",
      handler: async (req, res) => {
        const body = await readJson<{ goal?: string; rejected?: string[] }>(req);
        const goal = typeof body.goal === "string" ? body.goal.slice(0, 200) : "";
        const rejected = Array.isArray(body.rejected) ? body.rejected.filter((x): x is string => typeof x === "string") : [];
        const albums = (await listAlbums(REPO_ROOT, photosRoot)).filter((a) => a.photoCount > 0);
        const candidates = albums.map((a) => ({ id: a.id, label: a.label }));
        let scores: Record<string, number> = {};
        let decidedBy: "jev" | "mock" | "none" = provider.kind;
        try {
          const ids = candidates.filter((c) => !rejected.includes(c.id)).map((c) => c.id);
          if (ids.length) {
            const d = await provider.choose({ goal, descartados: rejected.map(humanize) }, "¿Qué álbum de fotos quiere ver la persona?", Object.fromEntries(ids.map((id) => [id, humanize(id)])));
            scores = scoresFromDecision(d, ids);
          }
        } catch (err) {
          // Sin Jev no se decide nada: se ofrecen opciones en orden alfabético para que elija la persona.
          console.warn("[refine] Jev no respondió:", (err as Error).message);
          decidedBy = "none";
        }
        const r = refine(candidates, scores, { rejected, minConfidence: decidedBy === "none" ? 2 : e.minConfidence });
        sendJson(res, 200, { ...r, provider: decidedBy });
      },
    },
    {
      method: "GET",
      path: "/api/desktop/tasks/:id/selection",
      handler: (_req, res, params) => {
        const sel = executor.selection(params.id!);
        if (!sel) throw new HttpError(404, "La tarea no eligió nada");
        sendJson(res, 200, sel);
      },
    },
    ...(["pause", "resume", "cancel"] as const).map(
      (verb): Route => ({
        method: "POST",
        path: `/api/desktop/tasks/:id/${verb}`,
        handler: (_req, res, params) => {
          const ok = executor[verb](params.id!);
          sendJson(res, ok ? 200 : 409, { ok });
        },
      }),
    ),
  ];

  return { routes, executor, provider, adapter };
}

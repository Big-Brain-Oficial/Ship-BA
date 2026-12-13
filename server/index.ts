// Dueño: Integrante 4. Servidor local: monta las rutas de cada módulo. No tiene lógica de producto.
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { env } from "./env.ts";
import { HttpError, match, sendJson, type Route } from "./http.ts";
import { serveStatic } from "./static.ts";
import { communicationRoutes, serverVoiceHealth } from "../src/modules/communication/server/routes.ts";
import { createDesktopModule } from "../src/modules/desktop-execution/routes.ts";
import type { HealthResponse } from "../src/contracts/index.ts";

const DIST = fileURLToPath(new URL("../dist", import.meta.url));

const desktop = createDesktopModule(env);

const health: Route = {
  method: "GET",
  path: "/api/health",
  handler: (_req, res) => {
    const body: HealthResponse = {
      ok: true,
      platform: process.platform,
      providers: {
        llm: env.llm.provider === "openai" && env.llm.apiKey && env.llm.model ? "openai" : "mock",
        tts: serverVoiceHealth(env), // "elevenlabs" = voz del servidor (Gemini o ElevenLabs); sin clave, "browser"
        decision: desktop.provider.kind,
        desktop: !env.desktop.enabled ? "disabled" : env.desktop.dryRun ? "dry_run" : "enabled",
      },
    };
    sendJson(res, 200, body);
  },
};

const routes: Route[] = [health, ...communicationRoutes(env), ...desktop.routes];

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  for (const route of routes) {
    const params = match(route, req.method ?? "GET", url.pathname);
    if (!params) continue;
    try {
      await route.handler(req, res, params, url);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      console.error(`[api] ${req.method} ${url.pathname} →`, (err as Error).message);
      if (!res.headersSent) sendJson(res, status, { error: (err as Error).message });
    }
    return;
  }
  // Modo producción (npm start): la web compilada sale del mismo servidor.
  if (await serveStatic(DIST, req, res, url.pathname)) return;
  sendJson(res, 404, { error: "No existe" });
});

// Solo esta máquina: nadie del wifi puede pedir acciones de escritorio ni usar las claves.
server.listen(env.port, "127.0.0.1", () => {
  console.log(`[api] http://127.0.0.1:${env.port}  ·  llm=${env.llm.provider} tts=${env.tts.provider} decision=${desktop.provider.kind} desktop=${env.desktop.enabled ? (env.desktop.dryRun ? "dry_run" : "real") : "off"}`);
});

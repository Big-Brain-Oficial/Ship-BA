import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { withWindowsTools } from "../server/env.ts";
import { resolveStatic, serveStatic } from "../server/static.ts";

test("web compilada: sirve dist, no se sale de la carpeta y no tapa /api", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "hablar-"));
  const dist = join(root, "dist");
  writeFileSync(join(root, "secreto.json"), "{}");
  const server = createServer(async (req, res) => {
    const path = (req.url ?? "/").split("?")[0]!;
    if (!(await serveStatic(dist, req, res, path))) res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => {
    server.close();
    rmSync(root, { recursive: true, force: true });
  });
  const get = (p: string, method = "GET") => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${p}`, { method });

  assert.equal((await get("/")).status, 404, "sin compilar no hay web");
  mkdirSync(join(dist, "assets"), { recursive: true });
  writeFileSync(join(dist, "index.html"), "<title>Hablar con los ojos</title>");
  writeFileSync(join(dist, "assets", "app.js"), "1");

  const home = await get("/?demo");
  assert.match(home.headers.get("content-type")!, /text\/html/);
  assert.match(await home.text(), /Hablar con los ojos/);
  assert.match((await get("/assets/app.js")).headers.get("content-type")!, /javascript/);
  for (const p of ["/api/health", "/api", "/no-existe.js", "/..%2fsecreto.json", "/..%5csecreto.json", "/%00", "/%zz"]) {
    assert.equal((await get(p)).status, 404, p);
  }
  assert.equal((await get("/", "POST")).status, 404);
  assert.equal(resolveStatic(dist, "/../secreto.json"), null);
});

test("Windows: agrega la carpeta de PowerShell al PATH solo si falta", () => {
  const ps = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0";
  assert.equal(withWindowsTools("C:\\node", "C:\\Windows"), `C:\\node;C:\\Windows\\System32;${ps}`);
  const full = `C:\\WINDOWS\\system32\;${ps}\\`;
  assert.equal(withWindowsTools(full, "C:\\Windows"), full);
});

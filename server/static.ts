// Dueño: Integrante 4. Modo producción: sirve la web compilada (dist/) desde el mismo servidor local.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, isAbsolute, join, relative, resolve } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
};

/** Archivo de `dist` que corresponde a la ruta, o null si se sale de la carpeta. Pura. */
export function resolveStatic(dist: string, pathname: string): string | null {
  let path: string;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (path.includes("\0")) return null;
  const file = resolve(dist, `.${path === "/" ? "/index.html" : path}`);
  const rel = relative(resolve(dist), file);
  return rel === "" || rel.startsWith("..") || isAbsolute(rel) ? null : file;
}

/** Responde con un archivo de dist/. Devuelve false si no le corresponde (API, sin compilar, no existe). */
export async function serveStatic(dist: string, req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  if (pathname === "/api" || pathname.startsWith("/api/")) return false;
  if (!existsSync(join(dist, "index.html"))) return false;
  const file = resolveStatic(dist, pathname);
  const type = file && TYPES[extname(file).toLowerCase()];
  if (!file || !type) return false;
  let body: Buffer;
  try {
    body = await readFile(file);
  } catch {
    return false;
  }
  // Los nombres de assets/ llevan hash; index.html se pide siempre para tomar la última compilación.
  res.writeHead(200, {
    "Content-Type": type,
    "Content-Length": body.length,
    "Cache-Control": pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
  });
  res.end(req.method === "HEAD" ? undefined : body);
  return true;
}

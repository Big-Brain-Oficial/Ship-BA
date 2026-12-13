// Modo producción: compila la web si hace falta y levanta solo el servidor local (web + API en el mismo puerto).
// --compilar: solo compila (lo usa scripts/windows/Iniciar.bat antes de levantar el servidor).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const salida = join(root, "dist", "index.html");
// .env también: las variables VITE_* quedan fijas al compilar.
const FUENTES = ["src", "index.html", "vite.config.ts", "package-lock.json", ".env", ".env.local", "scripts/start.mjs"];

function ultimoCambio(ruta) {
  if (!existsSync(ruta)) return 0;
  const info = statSync(ruta);
  if (!info.isDirectory()) return info.mtimeMs;
  return Math.max(info.mtimeMs, ...readdirSync(ruta).map((n) => ultimoCambio(join(ruta, n))));
}

// Después de un git pull puede faltar una dependencia nueva: se instala sola (necesita internet).
const paquete = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const faltan = () => Object.keys({ ...paquete.dependencies, ...paquete.devDependencies }).filter((d) => !existsSync(join(root, "node_modules", d)));
if (faltan().length) {
  console.log(`Instalando dependencias: ${faltan().join(", ")}…`);
  const npm = join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
  if (existsSync(npm)) spawnSync(process.execPath, [npm, "install", "--no-audit", "--no-fund"], { cwd: root, stdio: "inherit" });
  if (faltan().length) {
    console.error('Faltan dependencias. Corré "npm install" en la carpeta del proyecto.');
    process.exit(1);
  }
}

const desde = existsSync(salida) ? statSync(salida).mtimeMs : 0;
if (FUENTES.some((f) => ultimoCambio(join(root, f)) > desde)) {
  console.log("Preparando la aplicación…");
  const r = spawnSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--logLevel", "warn"], {
    cwd: root,
    stdio: "inherit",
    // El panel de pruebas arranca cerrado: taparía las opciones de la derecha. Se abre con H.
    env: { ...process.env, VITE_SHOW_HARNESS: "false" },
  });
  if (r.status !== 0) {
    if (!desde) process.exit(1);
    console.error("No se pudo compilar: uso la versión anterior.");
  }
}

if (!process.argv.includes("--compilar")) {
  const servidor = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], { cwd: root, stdio: "inherit" });
  servidor.on("exit", (codigo) => process.exit(codigo ?? 1));
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => servidor.kill());
}

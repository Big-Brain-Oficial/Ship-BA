// Levanta la web (Vite) y el servidor local juntos, sin shell: en Windows no depende de cmd.exe.
// Si uno se cae, corta los dos.
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

const procesos = [
  { nombre: "web", color: 36, args: ["node_modules/vite/bin/vite.js"] },
  { nombre: "api", color: 35, args: ["node_modules/tsx/dist/cli.mjs", "watch", "server/index.ts"] },
];

const hijos = [];
let cerrando = false;

function prefijar(entrada, salida, { nombre, color }) {
  const prefijo = salida.isTTY ? `\x1b[${color}m[${nombre}]\x1b[0m` : `[${nombre}]`;
  createInterface({ input: entrada }).on("line", (linea) => salida.write(`${prefijo} ${linea}\n`));
}

function cortar(hijo) {
  if (!hijo.pid || hijo.exitCode !== null || hijo.signalCode !== null) return;
  if (process.platform === "win32") {
    // tsx watch tiene procesos hijos: /T corta el árbol entero y libera el puerto.
    const r = spawnSync("taskkill", ["/pid", String(hijo.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    if (r.error || r.status !== 0) hijo.kill();
  } else {
    hijo.kill("SIGTERM");
  }
}

function cerrar(codigo) {
  if (cerrando) return;
  cerrando = true;
  process.exitCode = codigo;
  hijos.forEach(cortar);
}

for (const proceso of procesos) {
  // stdin ignorado: los atajos de teclado de Vite y tsx no aplican con dos procesos a la vez.
  const hijo = spawn(process.execPath, proceso.args, {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  hijos.push(hijo);
  prefijar(hijo.stdout, process.stdout, proceso);
  prefijar(hijo.stderr, process.stderr, proceso);
  hijo.on("error", (error) => {
    console.error(`[${proceso.nombre}] no arrancó: ${error.message}`);
    cerrar(1);
  });
  hijo.on("exit", (codigo, senal) => {
    if (cerrando) return;
    console.error(`[${proceso.nombre}] se cortó (${senal ?? `código ${codigo}`}). Cierro todo.`);
    cerrar(codigo || 1);
  });
}

for (const senal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(senal, () => cerrar(0));

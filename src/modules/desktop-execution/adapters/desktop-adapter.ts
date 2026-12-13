// Módulo C · SOLO SERVIDOR · Controlador del escritorio, desacoplado de Jev. Dueño: Integrante 3.
// execFile con argumentos (sin shell) para evitar inyección. Solo abre cosas; nunca borra ni envía.
//
// TODO(Integrante 3): elegir UN sistema operativo para la demo (el de la notebook que presenta)
// y probar las 6 acciones del catálogo ahí. Los otros quedan como "debería andar".

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { DesktopOperation, OsMap } from "../catalog.ts";

const run = promisify(execFile);

export interface DesktopAdapter {
  readonly platform: NodeJS.Platform;
  readonly dryRun: boolean;
  open(op: DesktopOperation): Promise<void>;
  /** Nombres de procesos/apps visibles. [] si no se puede saber. */
  runningApps(): Promise<string[]>;
}

const pick = (m: OsMap, p: NodeJS.Platform): string | undefined => m[p as keyof OsMap];

export class NodeDesktopAdapter implements DesktopAdapter {
  readonly dryRun = false;
  constructor(readonly platform: NodeJS.Platform = process.platform) {}

  async open(op: DesktopOperation): Promise<void> {
    const target = op.kind === "open_url" ? op.url : pick(op.app, this.platform);
    if (!target) throw new Error(`Sin aplicación definida para ${this.platform}`);
    if (op.kind === "open_url" && !/^https:\/\//.test(target)) throw new Error("Solo URLs https");

    switch (this.platform) {
      case "darwin":
        await run("open", op.kind === "open_app" ? ["-a", target] : [target]);
        return;
      case "win32":
        // "" = título vacío de la ventana (Node lo pasa como "" a cmd).
        await run("cmd", ["/c", "start", "", target], { windowsHide: true });
        return;
      default:
        await run(op.kind === "open_app" ? target : "xdg-open", op.kind === "open_app" ? [] : [target], { timeout: 3000 }).catch(
          (e: NodeJS.ErrnoException & { killed?: boolean }) => {
            // Apps de Linux que quedan abiertas hacen "timeout": eso es éxito.
            if (!e.killed) throw e;
          },
        );
    }
  }

  async runningApps(): Promise<string[]> {
    try {
      if (this.platform === "darwin") {
        const { stdout } = await run("osascript", [
          "-e",
          'tell application "System Events" to get name of (processes where background only is false)',
        ]);
        return stdout.split(",").map((s) => s.trim()).filter(Boolean);
      }
      if (this.platform === "win32") {
        const { stdout } = await run("tasklist", ["/fo", "csv", "/nh"]);
        return stdout.split("\n").map((l) => l.split(",")[0]?.replace(/"/g, "").trim() ?? "").filter(Boolean);
      }
      const { stdout } = await run("ps", ["-eo", "comm"]);
      return stdout.split("\n").map((s) => s.trim()).filter(Boolean);
    } catch {
      return [];
    }
  }
}

/** DESKTOP_DRY_RUN=true: registra lo que haría. Para tests y para probar sin abrir nada. */
export class DryRunDesktopAdapter implements DesktopAdapter {
  readonly dryRun = true;
  readonly opened: DesktopOperation[] = [];
  constructor(readonly platform: NodeJS.Platform = process.platform) {}

  async open(op: DesktopOperation): Promise<void> {
    this.opened.push(op);
    console.log("[desktop:dry-run] abriría", op.kind === "open_url" ? op.url : pick(op.app, this.platform));
  }

  async runningApps(): Promise<string[]> {
    return this.opened.flatMap((op) => (op.kind === "open_app" ? Object.values(op.app) : []));
  }
}

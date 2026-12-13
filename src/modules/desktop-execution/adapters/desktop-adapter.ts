// Módulo C · SOLO SERVIDOR · Controlador del escritorio, desacoplado de Jev. Dueño: Integrante 3.
// Sin shell: execFile con argumentos fijos. En Windows los datos (URL, app) viajan por variables
// de entorno hacia un script de PowerShell constante, así que no hay cmd ni inyección posible.
// Solo abre cosas y lee títulos de ventanas; nunca borra ni envía.
// Sistema operativo de la demo: Windows (ThinkPad). macOS y Linux quedan como "debería andar".

import { execFile, spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { DesktopOperation, MediaKey, OsMap } from "../catalog.ts";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { mergeTrackInfo, type TrackInfo } from "../media-library.ts";

const run = promisify(execFile);

/** Raíz del repo, resuelta desde este archivo (no depende del cwd: ThinkPad.mjs puede correr desde otra carpeta). */
export const REPO_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

export interface DesktopAdapter {
  readonly platform: NodeJS.Platform;
  readonly dryRun: boolean;
  /** Si este sistema permite leer títulos de ventanas (hoy solo Windows). Si no, no se espera por ellos. */
  readonly canReadWindows: boolean;
  /** Si este sistema puede mandar teclas multimedia (hoy solo Windows). Si no, no se ofrecen. */
  readonly canPressMediaKeys: boolean;
  open(op: DesktopOperation): Promise<void>;
  /** Nombres de procesos/apps visibles. [] si no se puede saber. */
  runningApps(): Promise<string[]>;
  /** Títulos de las ventanas de primer nivel. [] si no se puede saber. */
  windowTitles(): Promise<string[]>;
  /** Subcarpetas de `root` (relativa a la base de archivos). Solo lectura. */
  listFolders(root: string): Promise<string[]>;
  /** Abre la subcarpeta `name` de `root` en el explorador del sistema. */
  openFolder(root: string, name?: string): Promise<void>;
  /** Tecla multimedia global (no cambia el foco). */
  pressMediaKey(key: MediaKey): Promise<void>;
  /** Reproduce un archivo de `root` con el reproductor del sistema. */
  playMedia(root: string, file: string): Promise<void>;
  /** Qué está sonando según el sistema. null si no hay nada o no se puede saber. */
  mediaState(): Promise<MediaState | null>;
  /** Trae al frente la ventana cuyo título empieza con `title`. */
  focusWindow(title: string): Promise<boolean>;
  /** Nombres (sin extensión) de las pistas de audio de `root`: así se reconoce la música propia al verificar. */
  listTracks(root: string): Promise<string[]>;
  /** Pistas de `root` con título y descripción (musica.json): los candidatos entre los que elige Jev. */
  listTrackInfo(root: string): Promise<TrackInfo[]>;
}

async function readTrackInfo(base: string, root: string): Promise<TrackInfo[]> {
  let dir: string;
  let files: string[];
  try {
    dir = resolveInside(base, root);
    files = (await readdir(dir, { withFileTypes: true })).filter((e) => e.isFile()).map((e) => e.name);
  } catch {
    return [];
  }
  let meta: unknown = null;
  const metaFile = join(dir, "musica.json");
  if (existsSync(metaFile)) {
    try {
      meta = JSON.parse(readFileSync(metaFile, "utf8"));
    } catch {
      console.warn("[desktop] musica.json ilegible: uso los nombres de archivo");
    }
  }
  return mergeTrackInfo(files, meta);
}

const AUDIO = /\.(wav|mp3|m4a|flac|ogg|wma)$/i;

async function listTrackNames(base: string, root: string): Promise<string[]> {
  try {
    const entries = await readdir(resolveInside(base, root), { withFileTypes: true });
    return entries.filter((e) => e.isFile() && AUDIO.test(e.name)).map((e) => e.name.replace(AUDIO, ""));
  } catch {
    return [];
  }
}

export interface MediaState {
  status: "Playing" | "Paused" | "Stopped" | "Changing" | "Opened" | "Closed" | string;
  title: string;
}

/** Título de la ventana del comunicador (index.html). Para volver a él después de abrir algo. */
export const COMMUNICATOR_TITLE = "Hablar con los ojos";

/** Lo único que se reproduce: audio y listas. Otra extensión (.bat, .exe, .lnk) se ejecutaría al abrirla. */
export const MEDIA_FILE = /^[\w .-]+\.(m3u|mp3|wav)$/i;

/** Ruta del archivo de audio, dentro de su carpeta y con extensión permitida. */
export function resolveMedia(base: string, root: string, file: string): string {
  if (!MEDIA_FILE.test(file)) throw new Error("Archivo no permitido: solo .m3u, .mp3 o .wav");
  return resolveInside(base, root, file);
}

/** Parsea la salida del script de estado multimedia. */
export function parseMediaState(stdout: string): MediaState | null {
  const text = stdout.trim();
  if (!text || text === "null") return null;
  const d: unknown = JSON.parse(text);
  if (typeof d !== "object" || d === null) return null;
  const o = d as Record<string, unknown>;
  return { status: String(o.status ?? ""), title: String(o.title ?? "") };
}

/** Códigos de tecla virtual de Windows. */
export const MEDIA_VK: Record<MediaKey, number> = {
  play_pause: 0xb3,
  next: 0xb0,
  previous: 0xb1,
  volume_up: 0xaf,
  volume_down: 0xae,
  mute: 0xad,
};

export interface CommandSpec {
  file: string;
  args: string[];
  /** Variables extra para el proceso (en Windows llevan los datos, nunca los argumentos). */
  env?: Record<string, string>;
  /** Linux: apps que quedan abiertas terminan por timeout y eso es éxito. */
  timeoutIsSuccess?: boolean;
}

export interface OpenOptions {
  /** Navegador para abrir URLs en ventana nueva (Windows). Si falla, se usa el predeterminado. */
  browser?: string;
  /** Base absoluta para las carpetas del catálogo. Default: raíz del repo. */
  filesRoot?: string;
}

const SAFE_NAME = /^[\w .-]+$/;

/**
 * Resuelve `root` (y opcionalmente `name`) dentro de `base`. Rechaza rutas absolutas, "..",
 * nombres con caracteres raros y todo lo que termine fuera de la base. Pura.
 */
export function resolveInside(base: string, root: string, name?: string): string {
  if (isAbsolute(root)) throw new Error("La carpeta del catálogo tiene que ser relativa");
  if (name !== undefined && (!SAFE_NAME.test(name) || name === "." || name === "..")) throw new Error("Nombre de carpeta no permitido");
  const rootAbs = resolve(base, root);
  const target = name === undefined ? rootAbs : resolve(rootAbs, name);
  for (const [outer, inner] of [[base, rootAbs], [rootAbs, target]] as const) {
    const rel = relative(outer, inner);
    if (rel.startsWith("..") || isAbsolute(rel)) throw new Error("Ruta fuera de la carpeta permitida");
  }
  return target;
}

/** Comando para abrir una carpeta ya validada. Pura. */
export function buildOpenFolderCommand(absPath: string, platform: NodeJS.Platform): CommandSpec {
  if (/["`]/.test(absPath)) throw new Error("Ruta con caracteres no permitidos");
  switch (platform) {
    case "darwin":
      return { file: "open", args: [absPath] };
    case "win32":
      return { file: POWERSHELL, args: [...PS_FLAGS, PS_OPEN], env: { SHIPBA_KIND: "path", SHIPBA_TARGET: absPath, SHIPBA_BROWSER: "" } };
    default:
      return { file: "xdg-open", args: [absPath], timeoutIsSuccess: true };
  }
}

async function listSubfolders(base: string, root: string): Promise<string[]> {
  const entries = await readdir(resolveInside(base, root), { withFileTypes: true });
  return entries.filter((e) => e.isDirectory() && SAFE_NAME.test(e.name)).map((e) => e.name).sort();
}

const pick = (m: OsMap, p: NodeJS.Platform): string | undefined => m[p as keyof OsMap];

const POWERSHELL = "powershell.exe";
const PS_FLAGS = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command"];

// Ventana nueva para no tapar la pestaña de la app de mirada (Chrome frena las pestañas ocultas).
const PS_OPEN = [
  '$ErrorActionPreference = "Stop"',
  'if ($env:SHIPBA_KIND -eq "url") {',
  '  try { Start-Process -FilePath $env:SHIPBA_BROWSER -ArgumentList @("--new-window", $env:SHIPBA_TARGET) }',
  "  catch { Start-Process -FilePath $env:SHIPBA_TARGET }",
  "} else { Start-Process -FilePath $env:SHIPBA_TARGET }",
].join("\n");

// Tecla multimedia: el código llega por variable de entorno y se valida como número.
const PS_MEDIA = [
  '$ErrorActionPreference = "Stop"',
  "$vk = [byte]([int]$env:SHIPBA_VK)",
  "$sig = '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, System.UIntPtr dwExtraInfo);'",
  "$k = Add-Type -MemberDefinition $sig -Name ShipKey -Namespace ShipBA -PassThru",
  "$k::keybd_event($vk, 0, 0, [UIntPtr]::Zero)",
  "$k::keybd_event($vk, 0, 2, [UIntPtr]::Zero)",
].join("\n");

/** Comando para una tecla multimedia. Pura. Solo Windows por ahora. */
export function buildMediaKeyCommand(key: MediaKey, platform: NodeJS.Platform): CommandSpec {
  const vk = MEDIA_VK[key];
  if (vk === undefined) throw new Error("Tecla multimedia no permitida");
  if (platform !== "win32") throw new Error("Control multimedia disponible solo en Windows");
  return { file: POWERSHELL, args: [...PS_FLAGS, PS_MEDIA], env: { SHIPBA_VK: String(vk) } };
}

// Estado de la sesión multimedia de Windows (lo que muestra el panel de volumen).
const PS_MEDIA_STATE = [
  "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
  "Add-Type -AssemblyName System.Runtime.WindowsRuntime",
  "$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]",
  "function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $null = $task.Wait(3000); $task.Result }",
  "$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]",
  "$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])",
  "$s = $mgr.GetCurrentSession()",
  "if (-not $s) { 'null'; exit 0 }",
  "$p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])",
  "@{ status = $s.GetPlaybackInfo().PlaybackStatus.ToString(); title = $p.Title } | ConvertTo-Json -Compress",
].join("\n");

// Volver a una ventana por título (empieza con): WScript.Shell.AppActivate.
const PS_FOCUS = "if ((New-Object -ComObject WScript.Shell).AppActivate($env:SHIPBA_TITLE)) { 'true' } else { 'false' }";

const PS_WINDOWS = [
  "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
  "Add-Type -AssemblyName UIAutomationClient",
  "$root = [System.Windows.Automation.AutomationElement]::RootElement",
  "$all = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)",
  "$names = @(foreach ($e in $all) { $e.Current.Name }) | Where-Object { $_ }",
  "ConvertTo-Json -Compress -InputObject @($names)",
].join("\n");

/** Valida la operación y arma el comando. Pura: se testea sin abrir nada. */
export function buildOpenCommand(op: DesktopOperation, platform: NodeJS.Platform, opts: OpenOptions = {}): CommandSpec {
  if (op.kind === "pick_folder") throw new Error("pick_folder se abre con openFolder, después de que Jev elige");
  if (op.kind === "media_key") throw new Error("media_key se ejecuta con pressMediaKey");
  if (op.kind === "play_media") throw new Error("play_media se ejecuta con playMedia");
  const target = op.kind === "open_url" ? op.url : pick(op.app, platform);
  if (!target) throw new Error(`Sin aplicación definida para ${platform}`);
  if (op.kind === "open_url") {
    if (!/^https:\/\//.test(target)) throw new Error("Solo URLs https");
    // Sin espacios ni comillas: Start-Process une los argumentos con espacios.
    if (/[\s"'`]/.test(target)) throw new Error("URL con caracteres no permitidos");
  } else if (!/^[\w .-]+$/.test(target)) {
    throw new Error("Nombre de aplicación no permitido");
  }

  switch (platform) {
    case "darwin":
      return { file: "open", args: op.kind === "open_app" ? ["-a", target] : [target] };
    case "win32":
      return {
        file: POWERSHELL,
        args: [...PS_FLAGS, PS_OPEN],
        env: { SHIPBA_KIND: op.kind === "open_url" ? "url" : "app", SHIPBA_TARGET: target, SHIPBA_BROWSER: opts.browser || "chrome" },
      };
    default:
      return op.kind === "open_app"
        ? { file: target, args: [], timeoutIsSuccess: true }
        : { file: "xdg-open", args: [target], timeoutIsSuccess: true };
  }
}

/** Parsea la salida JSON del script de ventanas (PowerShell devuelve string suelto si hay una sola). */
export function parseWindowTitles(stdout: string): string[] {
  const text = stdout.trim();
  if (!text) return [];
  const data: unknown = JSON.parse(text);
  const list = Array.isArray(data) ? data : [data];
  return list.filter((t): t is string => typeof t === "string").map((t) => t.trim()).filter(Boolean);
}

/**
 * Espera a que el proceso TERMINE ("exit"), no a que se cierren sus pipes ("close"):
 * el Bloc de notas de Windows 11 hereda los pipes de PowerShell y los deja abiertos.
 */
function spawnUntilExit(cmd: CommandSpec, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd.file, cmd.args, {
      env: cmd.env ? { ...process.env, ...cmd.env } : process.env,
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true,
    });
    let stderr = "";
    child.stderr?.on("data", (c: Buffer) => (stderr += c.toString()));
    const timer = setTimeout(() => {
      child.kill();
      if (cmd.timeoutIsSuccess) resolve(); // Linux: la app sigue abierta, eso es éxito
      else reject(new Error("El sistema tardó demasiado en abrir"));
    }, timeoutMs);
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(stderr.trim().split("\n")[0] || `El sistema no pudo abrir (código ${code})`));
    });
  });
}

export class NodeDesktopAdapter implements DesktopAdapter {
  readonly dryRun = false;
  get canReadWindows(): boolean {
    return this.platform === "win32";
  }
  get canPressMediaKeys(): boolean {
    return this.platform === "win32";
  }
  constructor(
    readonly platform: NodeJS.Platform = process.platform,
    private opts: OpenOptions = {},
  ) {}

  async open(op: DesktopOperation): Promise<void> {
    const cmd = buildOpenCommand(op, this.platform, this.opts);
    await spawnUntilExit(cmd, cmd.timeoutIsSuccess ? 3000 : 8000);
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
        const { stdout } = await run("tasklist", ["/fo", "csv", "/nh"], { windowsHide: true });
        return stdout.split("\n").map((l) => l.split(",")[0]?.replace(/"/g, "").trim() ?? "").filter(Boolean);
      }
      const { stdout } = await run("ps", ["-eo", "comm"]);
      return stdout.split("\n").map((s) => s.trim()).filter(Boolean);
    } catch {
      return [];
    }
  }

  async windowTitles(): Promise<string[]> {
    try {
      if (this.platform === "win32") {
        const { stdout } = await run(POWERSHELL, [...PS_FLAGS, PS_WINDOWS], { windowsHide: true, timeout: 5000 });
        return parseWindowTitles(stdout);
      }
      // macOS/Linux: sin títulos confiables sin permisos extra; se verifica por proceso.
      return [];
    } catch {
      return [];
    }
  }

  listFolders(root: string): Promise<string[]> {
    return listSubfolders(this.opts.filesRoot ?? REPO_ROOT, root);
  }

  async openFolder(root: string, name?: string): Promise<void> {
    const path = resolveInside(this.opts.filesRoot ?? REPO_ROOT, root, name);
    await spawnUntilExit(buildOpenFolderCommand(path, this.platform), 8000);
  }

  async pressMediaKey(key: MediaKey): Promise<void> {
    await spawnUntilExit(buildMediaKeyCommand(key, this.platform), 8000);
  }

  async playMedia(root: string, file: string): Promise<void> {
    const path = resolveMedia(this.opts.filesRoot ?? REPO_ROOT, root, file);
    await spawnUntilExit(buildOpenFolderCommand(path, this.platform), 8000);
  }

  async mediaState(): Promise<MediaState | null> {
    if (this.platform !== "win32") return null;
    try {
      const { stdout } = await run(POWERSHELL, [...PS_FLAGS, PS_MEDIA_STATE], { windowsHide: true, timeout: 6000 });
      return parseMediaState(stdout);
    } catch {
      return null;
    }
  }

  listTracks(root: string): Promise<string[]> {
    return listTrackNames(this.opts.filesRoot ?? REPO_ROOT, root);
  }

  listTrackInfo(root: string): Promise<TrackInfo[]> {
    return readTrackInfo(this.opts.filesRoot ?? REPO_ROOT, root);
  }

  async focusWindow(title: string): Promise<boolean> {
    if (this.platform !== "win32") return false;
    try {
      const { stdout } = await run(POWERSHELL, [...PS_FLAGS, PS_FOCUS], {
        windowsHide: true,
        timeout: 5000,
        env: { ...process.env, SHIPBA_TITLE: title },
      });
      return stdout.trim() === "true";
    } catch {
      return false;
    }
  }
}

const safeDecode = (u: string): string => {
  try {
    return decodeURIComponent(u.replace(/\+/g, " "));
  } catch {
    return u;
  }
};

/** DESKTOP_DRY_RUN=true: registra lo que haría. Para tests y para probar sin abrir nada. */
export class DryRunDesktopAdapter implements DesktopAdapter {
  readonly dryRun = true;
  readonly canReadWindows: boolean = true;
  get canPressMediaKeys(): boolean {
    return this.platform === "win32";
  }
  readonly opened: DesktopOperation[] = [];
  readonly openedFolders: string[] = [];
  readonly pressedKeys: MediaKey[] = [];
  readonly played: string[] = [];
  readonly focused: string[] = [];
  /** Estado multimedia simulado: suena al reproducir; la tecla de pausa lo alterna. */
  simulatedMedia: MediaState | null = null;
  constructor(
    readonly platform: NodeJS.Platform = process.platform,
    private opts: OpenOptions = {},
  ) {}

  async open(op: DesktopOperation): Promise<void> {
    buildOpenCommand(op, this.platform); // mismas validaciones que el real
    this.opened.push(op);
    console.log("[desktop:dry-run] abriría", op.kind === "open_url" ? op.url : op.kind === "open_app" ? pick(op.app, this.platform) : op.kind === "pick_folder" ? op.root : op.kind === "play_media" ? op.file : op.key);
  }

  async runningApps(): Promise<string[]> {
    return this.opened.flatMap((op) => (op.kind === "open_app" ? Object.values(op.app) : []));
  }

  /** Simula una ventana por cada URL abierta (el "título" es la URL) y por cada carpeta. */
  async windowTitles(): Promise<string[]> {
    return [
      // Como Chrome: el título muestra el texto buscado, no la URL codificada.
      ...this.opened.flatMap((op) => (op.kind === "open_url" ? [safeDecode(op.url)] : [])),
      ...this.openedFolders.map((f) => `${f} - Explorador de archivos`),
    ];
  }

  /** Listar es solo lectura: también en dry-run se mira la carpeta real. */
  listFolders(root: string): Promise<string[]> {
    return listSubfolders(this.opts.filesRoot ?? REPO_ROOT, root);
  }

  async playMedia(root: string, file: string): Promise<void> {
    const path = resolveMedia(this.opts.filesRoot ?? REPO_ROOT, root, file);
    this.played.push(file);
    // Como el reproductor de Windows: el título es el nombre de la primera pista de la carpeta.
    // Pista suelta: su nombre. Playlist: la primera pista de la carpeta.
    const title = AUDIO.test(file) ? file.replace(AUDIO, "") : ((await this.listTracks(root)).sort()[0] ?? file);
    this.simulatedMedia = { status: "Playing", title };
    console.log("[desktop:dry-run] reproduciría", path);
  }

  async mediaState(): Promise<MediaState | null> {
    return this.simulatedMedia;
  }

  listTracks(root: string): Promise<string[]> {
    return listTrackNames(this.opts.filesRoot ?? REPO_ROOT, root);
  }

  listTrackInfo(root: string): Promise<TrackInfo[]> {
    return readTrackInfo(this.opts.filesRoot ?? REPO_ROOT, root);
  }

  async focusWindow(title: string): Promise<boolean> {
    this.focused.push(title);
    return true;
  }

  async pressMediaKey(key: MediaKey): Promise<void> {
    buildMediaKeyCommand(key, this.platform); // mismas validaciones que el real
    this.pressedKeys.push(key);
    if (key === "play_pause" && this.simulatedMedia) {
      this.simulatedMedia = { ...this.simulatedMedia, status: this.simulatedMedia.status === "Playing" ? "Paused" : "Playing" };
    }
    console.log("[desktop:dry-run] tecla multimedia", key);
  }

  async openFolder(root: string, name?: string): Promise<void> {
    const path = resolveInside(this.opts.filesRoot ?? REPO_ROOT, root, name);
    this.openedFolders.push(name ?? root.split("/").filter(Boolean).at(-1) ?? root);
    console.log("[desktop:dry-run] abriría la carpeta", path);
  }
}

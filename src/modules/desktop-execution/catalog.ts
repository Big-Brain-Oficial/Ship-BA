// Módulo C · Catálogo permitido. Dueño: Integrante 3.
// REGLA: solo se ejecuta lo que está acá. Acciones locales, acotadas y reversibles (abrir, nunca borrar ni enviar).
// Compartido entre navegador y servidor: sin imports de Node.

export type OsMap = Partial<Record<"darwin" | "win32" | "linux", string>>;

export type DesktopOperation =
  | { kind: "open_url"; url: string }
  | { kind: "open_app"; app: OsMap }
  /** Observar las subcarpetas de `root` (relativa al repo), que Jev elija una según el objetivo y abrirla. */
  | { kind: "pick_folder"; root: string; question: string };

export interface DesktopAction {
  id: string;
  /** Lo que ve la persona en la tarjeta. */
  label: string;
  /** Objetivo en lenguaje natural (para Jev y logs). */
  goal: string;
  op: DesktopOperation;
  /** Nombre del proceso para verificar que quedó abierto (opcional). */
  verifyProcess?: OsMap;
  /** Texto del título de la ventana nueva (URLs). Se compara sin mayúsculas. */
  verifyWindow?: string;
  /** 0 a 1. Pesa cuando todavía no hay historial (arranque en frío). */
  priority: number;
}

export const DESKTOP_CATALOG: readonly DesktopAction[] = [
  {
    id: "whatsapp",
    label: "Abrir WhatsApp",
    goal: "Abrir WhatsApp Web para leer o mandar mensajes",
    op: { kind: "open_url", url: "https://web.whatsapp.com" },
    verifyWindow: "WhatsApp",
    priority: 0.9,
  },
  {
    id: "music",
    label: "Poner música",
    goal: "Abrir Spotify para escuchar música",
    op: { kind: "open_url", url: "https://open.spotify.com" },
    verifyWindow: "Spotify",
    priority: 0.8,
  },
  {
    id: "youtube",
    label: "Ver YouTube",
    goal: "Abrir YouTube para ver videos",
    op: { kind: "open_url", url: "https://www.youtube.com" },
    verifyWindow: "YouTube",
    priority: 0.7,
  },
  {
    id: "racing",
    label: "Noticias de Racing",
    goal: "Buscar las últimas noticias de Racing Club",
    op: { kind: "open_url", url: "https://www.google.com/search?q=Racing+Club+noticias&tbm=nws" },
    verifyWindow: "Racing",
    priority: 0.5,
  },
  {
    id: "photos",
    label: "Ver fotos",
    goal: "Ver las fotos de un viaje o de la familia",
    op: { kind: "pick_folder", root: "data/demo-fotos", question: "¿Qué álbum de fotos quiere ver la persona?" },
    priority: 0.6,
  },
  {
    id: "notes",
    label: "Escribir una nota",
    goal: "Abrir la aplicación de notas para escribir",
    op: { kind: "open_app", app: { darwin: "Notes", win32: "notepad", linux: "gedit" } },
    verifyProcess: { darwin: "Notes", win32: "notepad.exe", linux: "gedit" },
    priority: 0.4,
  },
  {
    id: "calculator",
    label: "Abrir la calculadora",
    goal: "Abrir la calculadora del sistema",
    op: { kind: "open_app", app: { darwin: "Calculator", win32: "calc", linux: "gnome-calculator" } },
    verifyProcess: { darwin: "Calculator", win32: "CalculatorApp.exe", linux: "gnome-calculator" },
    priority: 0.3,
  },
];

export function findAction(id: string): DesktopAction | undefined {
  return DESKTOP_CATALOG.find((a) => a.id === id);
}

export function describeOperation(a: DesktopAction): string {
  if (a.op.kind === "open_url") return `Abrir ${a.op.url}`;
  if (a.op.kind === "pick_folder") return "Elegir un álbum de fotos y abrirlo";
  return `Abrir la aplicación ${a.label.replace(/^Abrir (la )?/i, "")}`;
}

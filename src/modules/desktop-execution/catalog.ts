// Módulo C · Catálogo permitido. Dueño: Integrante 3.
// REGLA: solo se ejecuta lo que está acá. Acciones locales, acotadas y reversibles (abrir, nunca borrar ni enviar).
// Compartido entre navegador y servidor: sin imports de Node.

export type OsMap = Partial<Record<"darwin" | "win32" | "linux", string>>;

export type DesktopOperation =
  | { kind: "open_url"; url: string }
  | { kind: "open_app"; app: OsMap }
  /** Observar las subcarpetas de `root` (relativa al repo), que Jev elija una según el objetivo y abrirla. */
  | { kind: "pick_folder"; root: string; question: string }
  /** Tecla multimedia del sistema: actúa sobre lo que esté sonando sin sacarle el foco a la app de mirada. */
  | { kind: "media_key"; key: MediaKey }
  /** Reproducir un archivo o playlist local de una carpeta del perfil con el reproductor del sistema. */
  | { kind: "play_media"; root: string; file: string };

export type MediaKey = "play_pause" | "next" | "previous" | "volume_up" | "volume_down" | "mute";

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
  /** Disponible solo en este contexto (regla determinista). "media" = hay algo sonando. */
  requires?: "media";
  /** Arranca algo que suena: habilita las acciones con requires "media". */
  startsMedia?: boolean;
  /** Después de abrir, la pantalla vuelve sola al comunicador (si no, la app nueva lo tapa). */
  returnToCommunicator?: boolean;
  /** La persona termina la actividad sola, sin mouse ni teclado. Las que no, solo abren una app. */
  completes?: boolean;
}

/** "Ver fotos" queda fuera de la demo: las imágenes de data/demo-fotos son de relleno. Pasar a true para volver a mostrarla. */
export const PHOTOS_ENABLED: boolean = false;

/**
 * Lo personalizable de cada persona. Vive en data/desktop-profile.json (lo valida el servidor).
 * Sin datos personales en el repo: los valores de acá son de demostración.
 */
export interface DesktopProfile {
  photos: { enabled: boolean; root: string };
  music: { root: string; playlist: string };
  news: { topic: string };
  /** Lanzadores: abren una app y nada más. Se conservan por compatibilidad, no son protagonistas. */
  launchers: { whatsapp: boolean; youtube: boolean; spotify: boolean; notes: boolean; calculator: boolean };
}

export const DEFAULT_PROFILE: DesktopProfile = {
  photos: { enabled: PHOTOS_ENABLED, root: "data/demo-fotos" },
  music: { root: "data/demo-musica", playlist: "lista.m3u" },
  news: { topic: "noticias de hoy" },
  launchers: { whatsapp: true, youtube: true, spotify: true, notes: true, calculator: true },
};

const PHOTOS_QUESTION = "¿Qué álbum de fotos quiere ver la persona?";

export const PHOTOS_ACTION: DesktopAction = {
  id: "photos",
  label: "Ver fotos",
  goal: "Ver las fotos de un viaje o de la familia",
  op: { kind: "pick_folder", root: DEFAULT_PROFILE.photos.root, question: PHOTOS_QUESTION },
  priority: 0.6,
};

/** Único URI de aplicación permitido: en Windows, Spotify de la tienda no tiene un .exe que abrir por nombre. */
export const SPOTIFY_URI = "spotify:";

/** Arma el catálogo a partir del perfil. Pura: también se usa en el navegador y en tests. */
export function buildCatalog(profile: DesktopProfile): DesktopAction[] {
  const l = profile.launchers;
  const topic = profile.news.topic;
  const actions: (DesktopAction | false)[] = [
    {
      id: "music",
      label: "Poner música",
      goal: "Escuchar música",
      // Local: suena sin iniciar sesión ni clics; después se controla con la mirada.
      op: { kind: "play_media", root: profile.music.root, file: profile.music.playlist },
      startsMedia: true,
      completes: true,
      priority: 0.8,
    },
    // Control multimedia: se completa entero con la mirada, sin mouse ni foco.
    { id: "media-pause", label: "Pausar o seguir", goal: "Pausar o reanudar lo que está sonando", op: { kind: "media_key", key: "play_pause" }, priority: 0.5, requires: "media", completes: true },
    { id: "media-next", label: "Siguiente tema", goal: "Pasar al siguiente tema o video", op: { kind: "media_key", key: "next" }, priority: 0.45, requires: "media", completes: true },
    { id: "media-volume-down", label: "Bajar el volumen", goal: "Bajar el volumen de la compu", op: { kind: "media_key", key: "volume_down" }, priority: 0.4, requires: "media", completes: true },
    { id: "media-volume-up", label: "Subir el volumen", goal: "Subir el volumen de la compu", op: { kind: "media_key", key: "volume_up" }, priority: 0.35, requires: "media", completes: true },
    profile.photos.enabled && { ...PHOTOS_ACTION, op: { kind: "pick_folder", root: profile.photos.root, question: PHOTOS_QUESTION } },
    {
      id: "news",
      label: `Noticias: ${topic}`,
      goal: `Buscar noticias sobre ${topic}`,
      op: { kind: "open_url", url: `https://www.google.com/search?q=${encodeURIComponent(topic)}&tbm=nws` },
      verifyWindow: topic,
      priority: 0.4,
    },
    // Lanzadores (compatibilidad): abren la app y después hace falta teclado o mouse.
    l.whatsapp && {
      id: "whatsapp",
      label: "Abrir WhatsApp",
      goal: "Abrir WhatsApp Web para leer o mandar mensajes",
      op: { kind: "open_url", url: "https://web.whatsapp.com" },
      verifyWindow: "WhatsApp",
      priority: 0.35,
    },
    l.youtube && {
      id: "youtube",
      label: "Ver YouTube",
      goal: "Abrir YouTube para ver videos",
      op: { kind: "open_url", url: "https://www.youtube.com" },
      verifyWindow: "YouTube",
      startsMedia: true,
      priority: 0.3,
    },
    // Abre Spotify y vuelve: después se maneja con "Pausar o seguir", "Siguiente tema" y el volumen.
    l.spotify && {
      id: "spotify",
      label: "Abrir Spotify",
      goal: "Abrir Spotify para escuchar música",
      op: { kind: "open_app", app: { darwin: "Spotify", win32: SPOTIFY_URI, linux: "spotify" } },
      verifyProcess: { darwin: "Spotify", win32: "Spotify.exe", linux: "spotify" },
      returnToCommunicator: true,
      startsMedia: true,
      priority: 0.3,
    },
    l.notes && {
      id: "notes",
      label: "Escribir una nota",
      goal: "Abrir la aplicación de notas para escribir",
      op: { kind: "open_app", app: { darwin: "Notes", win32: "notepad", linux: "gedit" } },
      verifyProcess: { darwin: "Notes", win32: "notepad.exe", linux: "gedit" },
      priority: 0.2,
    },
    l.calculator && {
      id: "calculator",
      label: "Abrir la calculadora",
      goal: "Abrir la calculadora del sistema",
      op: { kind: "open_app", app: { darwin: "Calculator", win32: "calc", linux: "gnome-calculator" } },
      verifyProcess: { darwin: "Calculator", win32: "CalculatorApp.exe", linux: "gnome-calculator" },
      priority: 0.15,
    },
  ];
  return actions.filter((a): a is DesktopAction => Boolean(a));
}

/** Catálogo con el perfil de demostración (compatibilidad: navegador, mocks y tests). */
export const DESKTOP_CATALOG: readonly DesktopAction[] = buildCatalog(DEFAULT_PROFILE);

export function findAction(id: string): DesktopAction | undefined {
  return DESKTOP_CATALOG.find((a) => a.id === id);
}

export function describeOperation(a: DesktopAction): string {
  if (a.op.kind === "open_url") return `Abrir ${a.op.url}`;
  if (a.op.kind === "pick_folder") return "Elegir un álbum de fotos y abrirlo";
  if (a.op.kind === "media_key") return a.label;
  if (a.op.kind === "play_media") return "Reproducir la música de la carpeta del perfil";
  return `Abrir la aplicación ${a.label.replace(/^Abrir (la )?/i, "")}`;
}

// Módulo C · Pistas disponibles para que Jev elija. Dueño: Integrante 3. Pura (sin Node): la lectura de disco está en el adaptador.
// Los candidatos salen de lo que realmente hay en la carpeta del perfil. musica.json solo DESCRIBE pistas
// existentes (como las etiquetas de un MP3): no asocia frases con archivos. Una pista sin descripción usa su nombre.


export interface TrackInfo {
  /** Nombre del archivo: el único id que se puede reproducir. */
  id: string;
  /** Nombre sin extensión: lo que informa Windows como título al reproducir un WAV. */
  name: string;
  title: string;
  description: string;
}

export const AUDIO = /\.(wav|mp3|m4a|flac|ogg|wma)$/i;
const SAFE = /^[\p{L}\p{M}\p{N} ._()-]+$/u;
const humanize = (n: string): string => n.replace(AUDIO, "").replace(/^\d+[-_ ]*/, "").replace(/[-_]+/g, " ").trim();
const text = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Une los archivos reales con su descripción. Pura: lo descrito que no existe se ignora. */
export function mergeTrackInfo(files: readonly string[], meta: unknown): TrackInfo[] {
  const described = new Map<string, { title?: string; description?: string }>();
  const list = typeof meta === "object" && meta !== null && Array.isArray((meta as { tracks?: unknown }).tracks) ? (meta as { tracks: unknown[] }).tracks : [];
  for (const t of list) {
    if (typeof t !== "object" || t === null) continue;
    const o = t as Record<string, unknown>;
    if (typeof o.file === "string") described.set(o.file, { title: text(o.title, 60), description: text(o.description, 200) });
  }
  return files
    .filter((f) => AUDIO.test(f) && SAFE.test(f))
    .sort()
    .map((id) => {
      const d = described.get(id);
      const title = d?.title ?? humanize(id);
      return { id, name: id.replace(AUDIO, ""), title, description: d?.description ?? title };
    });
}


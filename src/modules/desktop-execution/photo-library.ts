// Módulo C · SOLO SERVIDOR · Biblioteca de fotos de solo lectura para el visor del comunicador. Dueño: Integrante 3.
// Se habla con ids (nombre de carpeta o de archivo tal como se listaron), nunca con rutas: un id que no
// aparece en el listado no existe. Todo queda dentro de la carpeta de fotos del perfil.

import { readdir } from "node:fs/promises";
import { extname } from "node:path";
import { resolveInside, SAFE_NAME } from "./adapters/desktop-adapter.ts";

export interface AlbumInfo {
  id: string;
  /** Nombre legible: "mar-del-plata-2024" → "mar del plata 2024". */
  label: string;
  photoCount: number;
  /** id de la primera foto, para mostrar de portada. */
  coverId: string | null;
}

export interface PhotoInfo {
  id: string;
  /** Posición (1 a N) para mostrar "3 de 12". */
  index: number;
  url: string;
}

export class NotFound extends Error {}

// Misma regla que el ejecutor: lo que Jev puede elegir es lo mismo que el visor puede mostrar.
const SAFE = SAFE_NAME;
const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".bmp": "image/bmp",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

export const humanize = (name: string): string => name.replace(/[-_]+/g, " ").trim();

async function entries(base: string, root: string, sub?: string) {
  try {
    return await readdir(resolveInside(base, root, sub), { withFileTypes: true });
  } catch {
    return [];
  }
}

async function photoIds(base: string, root: string, albumId: string): Promise<string[]> {
  const list = await entries(base, root, albumId);
  return list
    .filter((e) => e.isFile() && SAFE.test(e.name) && TYPES[extname(e.name).toLowerCase()])
    .map((e) => e.name)
    .sort();
}

export async function listAlbums(base: string, root: string): Promise<AlbumInfo[]> {
  const dirs = (await entries(base, root)).filter((e) => e.isDirectory() && SAFE.test(e.name)).map((e) => e.name).sort();
  return Promise.all(
    dirs.map(async (id) => {
      const photos = await photoIds(base, root, id);
      return { id, label: humanize(id), photoCount: photos.length, coverId: photos[0] ?? null };
    }),
  );
}

async function assertAlbum(base: string, root: string, albumId: string): Promise<void> {
  const albums = await listAlbums(base, root);
  if (!albums.some((a) => a.id === albumId)) throw new NotFound(`No existe el álbum ${albumId}`);
}

export async function listPhotos(base: string, root: string, albumId: string): Promise<PhotoInfo[]> {
  await assertAlbum(base, root, albumId);
  const ids = await photoIds(base, root, albumId);
  return ids.map((id, i) => ({
    id,
    index: i + 1,
    url: `/api/desktop/albums/${encodeURIComponent(albumId)}/photos/${encodeURIComponent(id)}`,
  }));
}

/** Ruta y tipo de una foto, solo si el id aparece en el listado del álbum. */
export async function photoFile(base: string, root: string, albumId: string, photoId: string): Promise<{ path: string; contentType: string }> {
  await assertAlbum(base, root, albumId);
  const ids = await photoIds(base, root, albumId);
  if (!ids.includes(photoId)) throw new NotFound(`No existe la foto ${photoId}`);
  const albumPath = resolveInside(base, root, albumId);
  return { path: resolveInside(albumPath, ".", photoId), contentType: TYPES[extname(photoId).toLowerCase()]! };
}

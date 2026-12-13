// Módulo C · SOLO SERVIDOR · Perfil del escritorio (data/desktop-profile.json). Dueño: Integrante 3.
// Valida cada campo: lo inválido se reemplaza por el valor de demostración y se avisa. Nunca rompe el arranque.
// Las carpetas tienen que ser relativas, dentro de data/ y sin "..": el escritorio solo mira lo configurado acá.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_PROFILE, type DesktopProfile } from "./catalog.ts";
import { REPO_ROOT } from "./adapters/desktop-adapter.ts";

export const PROFILE_FILE = join(REPO_ROOT, "data", "desktop-profile.json");

const DATA_DIR = /^data\/[\w .\/-]+$/;
const FILE_NAME = /^[\w .-]+$/;
// Va a una URL de búsqueda: letras (con acentos), números y espacios.
const TOPIC = /^[\p{L}\p{N} ]{1,40}$/u;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

function dataDir(v: unknown, fallback: string, field: string, warn: (m: string) => void): string {
  if (typeof v === "string" && DATA_DIR.test(v) && !v.split("/").includes("..")) return v.replace(/\/+$/, "");
  if (v !== undefined) warn(`${field}: tiene que ser una carpeta dentro de data/ (se usa ${fallback})`);
  return fallback;
}

function bool(v: unknown, fallback: boolean, field: string, warn: (m: string) => void): boolean {
  if (typeof v === "boolean") return v;
  if (v !== undefined) warn(`${field}: tiene que ser true o false (se usa ${fallback})`);
  return fallback;
}

/** Valida un perfil crudo. Pura: devuelve el perfil efectivo y los avisos. */
export function parseDesktopProfile(raw: unknown): { profile: DesktopProfile; warnings: string[] } {
  const warnings: string[] = [];
  const warn = (m: string) => warnings.push(m);
  const d = DEFAULT_PROFILE;
  const r = isObj(raw) ? raw : {};
  if (!isObj(raw)) warn("el perfil no es un objeto JSON (se usa el de demostración)");
  const photos = isObj(r.photos) ? r.photos : {};
  const music = isObj(r.music) ? r.music : {};
  const news = isObj(r.news) ? r.news : {};
  const launchers = isObj(r.launchers) ? r.launchers : {};

  let playlist = d.music.playlist;
  if (typeof music.playlist === "string" && FILE_NAME.test(music.playlist)) playlist = music.playlist;
  else if (music.playlist !== undefined) warn(`music.playlist: nombre de archivo no válido (se usa ${playlist})`);

  let topic = d.news.topic;
  if (typeof news.topic === "string" && TOPIC.test(news.topic.trim())) topic = news.topic.trim();
  else if (news.topic !== undefined) warn(`news.topic: solo letras, números y espacios, hasta 40 (se usa "${topic}")`);

  return {
    warnings,
    profile: {
      photos: {
        enabled: bool(photos.enabled, d.photos.enabled, "photos.enabled", warn),
        root: dataDir(photos.root, d.photos.root, "photos.root", warn),
        mode: photos.mode === "viewer" || photos.mode === "explorer" ? photos.mode : (photos.mode !== undefined && warn(`photos.mode: "viewer" o "explorer" (se usa ${d.photos.mode})`), d.photos.mode),
      },
      music: { root: dataDir(music.root, d.music.root, "music.root", warn), playlist },
      news: { topic },
      launchers: {
        whatsapp: bool(launchers.whatsapp, d.launchers.whatsapp, "launchers.whatsapp", warn),
        youtube: bool(launchers.youtube, d.launchers.youtube, "launchers.youtube", warn),
        notes: bool(launchers.notes, d.launchers.notes, "launchers.notes", warn),
        calculator: bool(launchers.calculator, d.launchers.calculator, "launchers.calculator", warn),
      },
    },
  };
}

/** Lee el perfil del disco. Sin archivo o con JSON roto, usa el de demostración. */
export function loadDesktopProfile(file = PROFILE_FILE): DesktopProfile {
  if (!existsSync(file)) return DEFAULT_PROFILE;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    console.warn(`[desktop] perfil ilegible, uso el de demostración: ${(err as Error).message}`);
    return DEFAULT_PROFILE;
  }
  const { profile, warnings } = parseDesktopProfile(raw);
  for (const w of warnings) console.warn(`[desktop] perfil: ${w}`);
  return profile;
}

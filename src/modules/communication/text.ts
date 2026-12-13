// Módulo B · Utilidades de texto compartidas por navegador y servidor (sin dependencias).

/** Minúsculas, sin tildes ni signos: para comparar frases entre sí. */
export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const wordCount = (s: string): number => s.split(/\s+/).filter(Boolean).length;

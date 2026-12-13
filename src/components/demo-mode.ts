// Modo demo para proyector: se activa con ?demo en la URL (también ?demo=1 / ?demo=true).
// ?demo=0 o ?demo=false lo apaga. Pura: se testea sin navegador.

export function isDemoMode(search: string): boolean {
  const params = new URLSearchParams(search);
  if (!params.has("demo")) return false;
  const v = (params.get("demo") ?? "").toLowerCase();
  return v !== "0" && v !== "false";
}

/** En el navegador lee la URL actual; en Node (tests) da false. */
export const DEMO: boolean = typeof location !== "undefined" && isDemoMode(location.search);

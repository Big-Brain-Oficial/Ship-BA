// Módulo C · SOLO SERVIDOR · Sonda de Jev para C1. Dueño: Integrante 3.
// Uso (con TYPESAFE_API_KEY en .env):  npx tsx src/modules/desktop-execution/providers/jev-probe.ts [repeticiones]
// Lista los modelos, hace las mismas preguntas que la demo y mide latencias. Copiar la salida a docs/JEV.md.

import { existsSync } from "node:fs";
import { buildCatalog } from "../catalog.ts";
import { loadDesktopProfile } from "../profile.ts";
import { JevDecisionProvider } from "./jev-provider.ts";

if (existsSync(".env")) process.loadEnvFile(".env");

if (!process.env.TYPESAFE_API_KEY) {
  console.error("Falta TYPESAFE_API_KEY en .env (copiar de .env.example y completar).");
  process.exit(1);
}

const rounds =Math.max(1, Number(process.argv[2] ?? 5));
const jev = new JevDecisionProvider({
  apiKey: process.env.TYPESAFE_API_KEY ?? "",
  baseUrl: process.env.TYPESAFE_BASE_URL || "https://api.typesafe.ai",
  model: process.env.JEV_MODEL || "jev-latest",
  timeoutMs: Number(process.env.JEV_TIMEOUT_MS) || 2500,
});

const criteria = Object.fromEntries(buildCatalog(loadDesktopProfile()).map((a) => [a.id, a.goal]));
const cases = [
  { goal: "quiero escuchar música", expect: "music" },
  { goal: "ver qué pasó con Racing", expect: "news" },
  { goal: "anotar algo para no olvidarme", expect: "notes" },
];

function stats(xs: number[]): string {
  const s = [...xs].sort((a, b) => a - b);
  return `p50 ${s[Math.floor(s.length / 2)]} ms · máx ${s.at(-1)} ms · n=${s.length}`;
}

console.log(`modelo configurado: ${process.env.JEV_MODEL || "jev-latest"}`);
try {
  console.log("modelos disponibles:", JSON.stringify(await jev.listModels()));
} catch (err) {
  console.log("no se pudieron listar modelos:", (err as Error).message);
}

const chooseMs: number[] = [];
const yesNoMs: number[] = [];
let hits = 0;
for (let i = 0; i < rounds; i++) {
  for (const c of cases) {
    const d = await jev.choose({ goal: c.goal }, "¿Cuál de estas acciones cumple el objetivo de la persona?", criteria);
    chooseMs.push(jev.lastLatencyMs);
    if (d.answer === c.expect) hits++;
    if (i === 0) console.log(`choice "${c.goal}" → ${d.answer} (${d.confidence.toFixed(2)})`);
  }
  const p = await jev.yesNo(
    { goal: "Escuchar música", operation: "Reproducir la música de la carpeta del perfil", allowlisted: true, platform: "win32" },
    "La operación es local, acotada, reversible y coincide con el objetivo que la persona confirmó.",
  );
  yesNoMs.push(jev.lastLatencyMs);
  if (i === 0) console.log(`noul seguridad → ${p.toFixed(2)}`);
}
console.log(`choice: ${stats(chooseMs)} · aciertos ${hits}/${chooseMs.length}`);
console.log(`noul:   ${stats(yesNoMs)}`);

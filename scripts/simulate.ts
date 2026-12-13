// `npm run simulate`: corre el flujo completo en la terminal con mocks (sin navegador ni claves).
// Sirve para validar que la base compartida anda antes de enchufar cada módulo real.
import { Orchestrator } from "../src/modules/core/orchestrator.ts";
import { FREQUENT, QUICK_HELP } from "../src/modules/communication/phrases.ts";
import { DEMO_PROFILE } from "../src/config/profile.ts";
import { MockIntentGenerator, RecordingSpeechSynthesizer, ScriptedGestureSource, ScriptedTranscriber } from "../src/mocks/index.ts";
import { TaskExecutor } from "../src/modules/desktop-execution/executor/executor.ts";
import { DESKTOP_CATALOG } from "../src/modules/desktop-execution/catalog.ts";
import { MockDecisionProvider } from "../src/modules/desktop-execution/providers/mock-provider.ts";
import { DryRunDesktopAdapter } from "../src/modules/desktop-execution/adapters/desktop-adapter.ts";
import { InMemoryHistoryStore } from "../src/modules/desktop-execution/executor/history-store.ts";
import { InProcessDesktopClient, waitFor } from "../tests/helpers.ts";

const gestures = new ScriptedGestureSource();
const transcriber = new ScriptedTranscriber();
const tts = new RecordingSpeechSynthesizer(200);
const history = new InMemoryHistoryStore();
const executor = new TaskExecutor({
  catalog: DESKTOP_CATALOG,
  provider: new MockDecisionProvider(),
  adapter: new DryRunDesktopAdapter(),
  history,
  enabled: true,
  minConfidence: 0.7,
  stepDelayMs: 100,
});
const orch = new Orchestrator({
  gestures,
  transcriber,
  generator: new MockIntentGenerator(),
  tts,
  desktop: new InProcessDesktopClient(executor, history),
  profile: DEMO_PROFILE,
  quickHelp: QUICK_HELP,
  frequent: FREQUENT,
  resetAfterMs: 200,
});

let shown = 0;
orch.subscribe(() => {
  for (const l of orch.log.slice(shown)) console.log(`  ${l.kind.padEnd(6)} ${l.text}`);
  shown = orch.log.length;
});

await orch.start();
console.log("\n▶ Módulo 1 · Hablar con los ojos");
transcriber.say("¿Qué querés comer hoy?");
await waitFor(() => orch.state.phase === "Selecting");
gestures.gesture("LEFT");
gestures.gesture("BLINK_LONG");
await waitFor(() => orch.state.phase === "Listening", 5000);
console.log(`  dijo: "${tts.spoken.at(-1)?.text}"`);

console.log("\n▶ Módulo 2 · Actuar en la compu");
gestures.gesture("LEFT"); // de conversar al inicio
gestures.gesture("RIGHT"); // usar mi compu
await waitFor(() => orch.state.phase === "Selecting");
gestures.gesture("RIGHT");
gestures.gesture("BLINK_LONG");
await waitFor(() => orch.state.phase === "Listening", 5000);

console.log("\n▶ Ayuda rápida");
gestures.gesture("UP");
gestures.gesture("LEFT");
gestures.gesture("BLINK_LONG");
await waitFor(() => orch.state.phase === "Listening", 5000);
console.log(`  dijo (urgente): "${tts.spoken.at(-1)?.text}"`);

orch.stop();
console.log("\n✓ Simulación completa\n");

// Panel de pruebas (tecla H). Herramienta del equipo: muestra qué es mock, el log de eventos,
// métricas y el ranking del motor de elección; permite inyectar gestos y preguntas.
import { useEffect, useState } from "react";
import type { Gesture } from "../contracts/index.ts";
import type { Runtime } from "../modules/core/runtime.ts";
import type { CoreState } from "../modules/core/index.ts";
import { HttpDesktopClient } from "../modules/desktop-execution/index.ts";

const DEMO_QUESTIONS = ["¿Qué querés comer hoy?", "¿Cómo estás?", "¿Querés un mate?", "¿Ponemos el partido de Racing?"];

export function HarnessPanel({ runtime, state, onClose }: { runtime: Runtime; state: CoreState; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [, force] = useState(0);
  useEffect(() => {
    const id = setInterval(() => force((x) => x + 1), 500);
    return () => clearInterval(id);
  }, []);

  const gesture = (g: Gesture): void =>
    runtime.orch.dispatch({ type: "GESTURE", event: { type: "GESTURE", gesture: g, timestamp: Date.now(), confidence: 1, source: "mock" } });
  const ask = (text: string): void => {
    if (runtime.textInput) runtime.textInput.submit(text);
    else runtime.orch.dispatch({ type: "TRANSCRIPT", text, final: true });
  };
  const m = runtime.orch.metrics;
  const ranking = runtime.desktop instanceof HttpDesktopClient ? runtime.desktop.lastRanking : [];

  return (
    <aside className="harness">
      <header>
        <strong>Panel de pruebas</strong>
        <button onClick={onClose}>Cerrar (H)</button>
      </header>

      <div className="badges">
        {runtime.mocks.length === 0 ? <span className="badge real">todo real</span> : runtime.mocks.map((x) => <span key={x} className="badge mock">MOCK · {x}</span>)}
      </div>

      <h4>Gestos</h4>
      <div className="pad">
        <button onClick={() => gesture("UP")}>↑</button>
        <button onClick={() => gesture("LEFT")}>←</button>
        <button onClick={() => gesture("BLINK_LONG")}>parpadeo</button>
        <button onClick={() => gesture("RIGHT")}>→</button>
        <button onClick={() => runtime.orch.dispatch({ type: "TRACKING", event: { type: "TRACKING", status: state.faceLost ? "FACE_FOUND" : "FACE_LOST", timestamp: Date.now() } })}>
          {state.faceLost ? "cara ✓" : "perder cara"}
        </button>
      </div>
      <p className="tiny">Teclado: ← → ↑ · Espacio = parpadeo largo · F = cara · H = panel</p>

      <h4>Pregunta</h4>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
          setQ("");
        }}
      >
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Escribí lo que le preguntan…" />
      </form>
      <div className="chips">
        {DEMO_QUESTIONS.map((x) => (
          <button key={x} onClick={() => ask(x)}>
            {x}
          </button>
        ))}
      </div>

      <h4>Estado</h4>
      <p className="tiny">
        fase <b>{state.phase}</b> · modo {state.mode} · menú {state.menu ?? "—"} · página {state.page + 1} · turnos {state.turns.length}
      </p>
      <p className="tiny">
        pregunta→opciones <b>{m.lastSuggestMs ?? "—"} ms</b> · voz <b>{m.lastSpeakMs ?? "—"} ms</b> · <b>{m.lastWpm ?? "—"}</b> palabras/min
      </p>

      {ranking.length > 0 && (
        <>
          <h4>Motor de elección</h4>
          <ol className="ranking">
            {ranking.map((r) => (
              <li key={r.actionId}>
                {r.actionId} <b>{r.score.toFixed(2)}</b> <span>{r.reasons.join(" · ")}</span>
              </li>
            ))}
          </ol>
        </>
      )}

      <h4>Eventos</h4>
      <ol className="log">
        {runtime.orch.log
          .slice(-14)
          .reverse()
          .map((l, i) => (
            <li key={i} className={`log-${l.kind}`}>
              {l.text}
            </li>
          ))}
      </ol>
    </aside>
  );
}

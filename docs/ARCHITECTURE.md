# Arquitectura

Dos procesos en la misma notebook: el **navegador** (cámara, micrófono, interfaz y máquina de estados) y un **servidor local** en Node (claves, LLM, voz clonada, Jev y apertura de aplicaciones). Los cuatro módulos solo se hablan a través de `src/contracts/`.

```mermaid
flowchart TB
  subgraph Navegador["Navegador (Chrome) · :5173"]
    CAM[Cámara] --> A["A · Eye Tracking<br/>MediaPipe → GestureEvent"]
    MIC[Micrófono] --> B1["B · Voz a texto<br/>Web Speech es-AR"]
    A --> D["D · Core<br/>máquina de estados + orquestador"]
    B1 --> D
    D --> UI[Interfaz: tarjetas, ayuda rápida, progreso]
    D --> TTS["B · Voz<br/>navegador o clonada"]
  end
  subgraph Servidor["Servidor local (Node) · :8787"]
    S1["B · /api/suggest<br/>LLM → IntentOption SPEAK"]
    S2["B · /api/speak<br/>ElevenLabs"]
    C1["C · /api/actions/options<br/>motor de elección (+ Jev)"]
    C2["C · /api/desktop/tasks<br/>ejecutor + SSE"]
    C2 --> JEV["Jev (TypeSafe)<br/>choice + noul"]
    C2 --> OS["Adaptador del SO<br/>open / start / xdg-open"]
    C2 --> H[(historial JSONL)]
    H --> C1
  end
  D -- ConversationContext --> S1
  TTS -- texto --> S2
  D -- listOptions --> C1
  D -- DesktopTask --> C2
  C2 -- ExecutionEvent (SSE) --> D
```

## Por qué hay un servidor

1. Las claves (LLM, ElevenLabs, TypeSafe) no pueden vivir en el navegador.
2. Abrir aplicaciones necesita un proceso local; el navegador no puede.

Es `node:http` sin framework (`server/http.ts`): cada módulo exporta sus rutas y `server/index.ts` solo las monta.

## Módulos

| Módulo | Responsable | Entrada | Salida | Mock para desarrollar sin él |
| --- | --- | --- | --- | --- |
| A · Eye Tracking | Integrante 1 | Cámara | `GestureEvent`, `TrackingEvent` | `KeyboardGestureSource`, `ScriptedGestureSource` |
| B · Communication | Integrante 2 | Audio, `ConversationContext` | `IntentOption` (SPEAK), voz | `TextTranscriber`, `mock-llm.ts`, `MockIntentGenerator`, `RecordingSpeechSynthesizer` |
| C · Desktop (Jev) | Integrante 3 | `DesktopTask` | `ExecutionEvent`, `IntentOption` (DESKTOP_ACTION) | `MockDecisionProvider`, `DryRunDesktopAdapter`, `MockDesktopClient` |
| D · Product Core | Integrante 4 | Todo lo anterior | Estado de la app, `ConfirmedIntent` | — |

## Máquina de estados (`src/modules/core/state-machine.ts`)

Es una función pura: `(estado, evento) → (estado nuevo, efectos)`. No toca red ni DOM; el orquestador ejecuta los efectos y devuelve los resultados como eventos. Por eso se testea en Node.

```mermaid
stateDiagram-v2
  [*] --> Listening
  Listening --> Generating: pregunta oída / ← acciones
  Listening --> Selecting: ↑ ayuda rápida / → frases
  Generating --> Selecting: opciones listas
  Generating --> Cancelled: ↑
  Selecting --> Confirming: ← / →
  Selecting --> Generating: ↑ sin más páginas (pide otras)
  Confirming --> Selecting: ↑
  Confirming --> Speaking: parpadeo largo (SPEAK)
  Confirming --> Executing: parpadeo largo (DESKTOP_ACTION)
  Speaking --> Completed: terminó la voz
  Speaking --> Cancelled: ↑
  Executing --> Completed: SUCCEEDED
  Executing --> Cancelled: ↑ (en el acto; avisa CANCEL_TASK)
  Executing --> Error: FAILED
  Completed --> Listening
  Cancelled --> Listening
  Error --> Listening
```

Reglas que el código garantiza (y los tests verifican):

- Nada se dice ni se ejecuta sin parpadeo largo o clic explícito.
- Respuestas que llegan tarde (de una pregunta anterior) se descartan por `requestId`.
- Si se pierde la cara durante una ejecución, se pausa; el parpadeo largo reanuda y ↑ cancela.
- La ayuda rápida se dice con la voz local del navegador, con aviso sonoro, aunque no haya red.
- Si el escritorio está apagado (`DESKTOP_ENABLED=false`), ← muestra un aviso y el comunicador sigue igual.

## Módulo de escritorio con Jev

Jev es el modelo System One de TypeSafe: recibe un **estado** y **preguntas tipadas** y devuelve decisiones con probabilidad, no texto. Un solo endpoint: `POST https://api.typesafe.ai/v1/systemone`. Tipos de pregunta usados:

- `choice`: elegir una clave entre opciones (`criteria` = clave → descripción). Devuelve `choice`, `confidence`, `probabilities`.
- `noul`: probabilidad de que una afirmación sea verdadera. Devuelve `noul`.

Dónde se usa:

1. **Motor de elección** (`/api/actions/options`): `rankActions` ordena el catálogo por frecuencia, recencia y hora del día del historial; Jev, si está activo, suma su probabilidad según el contexto. Sin Jev el motor sigue andando.
2. **Objetivo libre → acción**: si la tarea no trae un `actionId` del catálogo, Jev elige con `choice`. Con confianza menor a `JEV_MIN_CONFIDENCE`, no se ejecuta (`LOW_CONFIDENCE`).
3. **Filtro de seguridad**: antes de abrir algo, `noul` sobre "local, acotada, reversible y coincide con lo confirmado". El catálogo es la regla dura; Jev es la segunda opinión.

El controlador del escritorio (`adapters/desktop-adapter.ts`) no sabe nada de Jev: abre URLs y aplicaciones con `execFile` (sin shell) y lista apps abiertas para verificar.

## Decisiones

| Decisión | Por qué |
| --- | --- |
| Vite + React + TypeScript | Lo más rápido para 4 personas en 4 horas; MediaPipe y Web Speech corren en el navegador |
| Máquina de estados pura | Se testea sin navegador; nadie rompe el flujo sin que falle un test |
| 2 opciones visibles + "otras" | Con 4 gestos no hay forma de elegir entre 4 y además confirmar |
| Catálogo cerrado de acciones | Seguridad: solo abrir cosas, nunca borrar ni enviar |
| Mocks detrás de cada interfaz | Los 4 avanzan sin esperar a nadie; la UI marca qué es mock |
| `fetch` en vez de SDKs | Menos dependencias y menos sorpresas de versión el día de la demo |

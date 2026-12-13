# Contratos (versión 1.0.0, congelada)

Fuente de verdad: `src/contracts/*.ts`. Este documento los resume. Si algo no coincide, manda el código.

## Cómo se cambia un contrato

1. Quien lo necesita avisa en el grupo con el cambio exacto.
2. Los 4 dicen que sí.
3. El Integrante 4 lo cambia en `main`, sube `CONTRACTS_VERSION` y avisa para que todos hagan `git pull --rebase`.

Agregar un campo **opcional** es barato. Renombrar o borrar, no: evitarlo después de las 15:45.

## Eventos y tipos

### `GestureEvent` (A → D)

| Campo | Tipo | Nota |
| --- | --- | --- |
| `type` | `"GESTURE"` | |
| `gesture` | `"LEFT" \| "RIGHT" \| "UP" \| "BLINK_LONG"` | Ya filtrado: sostenido el tiempo mínimo, sin duplicados |
| `timestamp` | `number` | ms desde epoch |
| `confidence` | `number` | 0 a 1. Teclado y mocks = 1 |
| `source` | `"mediapipe" \| "keyboard" \| "mock"` | |

### `TrackingEvent` (A → D)

`{ type: "TRACKING", status: "FACE_FOUND" | "FACE_LOST", timestamp }`. Con `FACE_LOST` durante una ejecución, el core pausa la tarea.

### `GestureSource` (interfaz que implementa A)

`start()`, `stop()`, `subscribe(listener) → unsubscribe`.

### `ConversationContext` (D → B)

| Campo | Tipo | Nota |
| --- | --- | --- |
| `transcript` | `string` | Lo último que le dijeron a la persona |
| `turns` | `ConversationTurn[]` | Máximo 6, el más viejo primero |
| `profile` | `UserProfile` | Gustos, personas, forma de hablar |
| `locale` | `"es-AR"` | |
| `localTime` | `string` | Hora legible |
| `rejected` | `string[]?` | Opciones ya descartadas con "otras" |

### `IntentOption` (B y C → D)

| Campo | Tipo | Nota |
| --- | --- | --- |
| `id` | `string` | Único |
| `kind` | `"SPEAK" \| "DESKTOP_ACTION"` | |
| `label` | `string` | Lo que se ve. Máximo ~12 palabras |
| `payload` | `{ text }` si SPEAK · `{ actionId, goal }` si DESKTOP_ACTION | |
| `source` | `"llm" \| "quick_help" \| "frequent" \| "choice_engine" \| "fallback"` | |
| `score` | `number?` | 0 a 1 |
| `urgent` | `boolean?` | Voz local, sin red, con aviso sonoro |

### `ConfirmedIntent` (solo lo crea D)

`{ option, confirmedAt, confirmedBy: "BLINK_LONG" | "CLICK" | "KEYBOARD" }`. Sin esto no se habla ni se ejecuta nada.

### `DesktopTask` (D → C)

`{ taskId, intentId, actionId, goal, requestedAt }`. `actionId` tiene que existir en el catálogo; si no, Jev intenta elegir a partir de `goal`.

### `ExecutionEvent` (C → D, por SSE)

| Campo | Tipo | Nota |
| --- | --- | --- |
| `taskId` | `string` | |
| `status` | `QUEUED \| PLANNING \| RUNNING \| PAUSED \| SUCCEEDED \| FAILED \| CANCELLED` | Los 3 últimos son finales |
| `progress` | `number` | 0 a 1 |
| `step` | `{ index, total, operation }?` | |
| `message` | `string` | Legible, en español |
| `result` | `{ verified, detail? }?` | En SUCCEEDED |
| `error` | `{ code, message }?` | `DISABLED`, `NOT_ALLOWED`, `LOW_CONFIDENCE`, `UNSAFE`, `PROVIDER_ERROR`, `OS_ERROR`, `TIMEOUT` |
| `decision` | `{ provider, question, answer, confidence }?` | Lo que decidió Jev, para mostrarlo |

### Estados del producto (`AppPhase`)

`Listening`, `Generating`, `Selecting`, `Confirming`, `Speaking`, `Executing`, `Completed`, `Cancelled`, `Error`.

## API HTTP del servidor local

| Método y ruta | Cuerpo | Respuesta | Dueño |
| --- | --- | --- | --- |
| `GET /api/health` | — | `HealthResponse`: qué proveedores son reales o mock | 4 |
| `POST /api/suggest` | `ConversationContext` | `{ options: IntentOption[], provider, latencyMs }` | 2 |
| `POST /api/speak` | `{ text }` | `audio/mpeg`, o 501 si no hay voz clonada | 2 |
| `GET /api/actions/options?limit=N` | — | `{ options, ranking }` | 3 |
| `POST /api/desktop/tasks` | `DesktopTask` | 202 `{ taskId }` | 3 |
| `GET /api/desktop/tasks/:id/events` | — | SSE, cada `data:` es un `ExecutionEvent` | 3 |
| `POST /api/desktop/tasks/:id/pause` · `resume` · `cancel` | — | `{ ok }` (409 si ya terminó) | 3 |

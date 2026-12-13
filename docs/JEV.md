# Jev y escritorio: notas reales (Integrante 3)

Qué está verificado, qué falta y cómo se prueba. Si algo no coincide con el código, manda el código.

## Qué hace Jev por la persona

La persona decide **qué** quiere con los ojos. Jev decide **cómo** y **qué mostrar primero**, para que haga falta menos gestos:

1. **Ordena las acciones** (`/api/actions/options`): con 2 opciones visibles, cada "otras" cuesta gestos. Jev suma su probabilidad al historial.
2. **No reemplaza acciones**: un `actionId` fuera del catálogo se rechaza con `NOT_ALLOWED`, sin consultar a Jev.
3. **Segunda opinión de seguridad** con `noul`. El catálogo es la regla dura.

## API (verificado en docs.typesafe.ai/api)

- `POST https://api.typesafe.ai/v1/systemone`, `Authorization: Bearer <clave>`. Cuerpo: `{ model, state, questions, assets? }`.
- Preguntas: `choice` (1 a 255 criterios), `noul` (probabilidad de verdadero), `score` (1 a 10 niveles), `box` (ubica algo en una imagen; requiere `TypeSafe-Danger-Zone-Images: true` y modelo de visión).
- Modelos: `GET /v1/models`. `jev-latest` aparece en los ejemplos de la doc; **confirmarlo con la sonda**.
- No documentado: latencia, rate limits, tamaño máximo del estado.

## Latencias (C1)

Pendiente: no hay clave en la notebook de desarrollo. Para medir:

```bash
npx tsx src/modules/desktop-execution/providers/jev-probe.ts 5
```

| Fecha | Máquina | Modelo | choice p50 / máx | noul p50 / máx | Aciertos |
| --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — |

En el servidor cada llamada también queda en el log: `[jev] choice 142 ms`.

## Escritorio en Windows (C2–C4), probado en Windows 11

| Acción | Cómo abre | Cómo se verifica | Resultado |
| --- | --- | --- | --- |
| Poner música | Reproduce `data/demo-musica/lista.m3u` con el reproductor de Windows | Windows informa **`Playing`** (sesión multimedia del sistema); después vuelve el foco al comunicador | OK: "Sonando: 01-melodia-tranquila", 5,7 s con la cuenta regresiva |
| Pausar / seguir | Tecla multimedia | El estado cambia `Playing` ↔ `Paused` | OK: "En pausa" y "Sonando de nuevo" |
| Siguiente, volumen | Tecla multimedia | No se puede verificar (WAV sin título) | Tecla enviada, `verified: false` |
| Noticias: {tema del perfil} | `Start-Process chrome --new-window <url>` (PowerShell, URL por variable de entorno) | Ventana **nueva** con el tema en el título (UI Automation) | OK, 5,7 s con la cuenta regresiva (antes, con Racing, fallaba: `cmd` cortaba la URL en `&`) |
| YouTube, WhatsApp | Igual | Título con "YouTube" / "WhatsApp" | Lanzadores: abren y nada más |
| Calculadora | `Start-Process calc` | Proceso `CalculatorApp.exe` | OK |
| Escribir una nota | `Start-Process notepad` | Proceso `notepad.exe` | OK (antes se colgaba 8 s: el Bloc de notas de Windows 11 hereda los pipes) |

- **Ventana nueva, nunca pestaña nueva:** si Spotify abre en la ventana de la app, Chrome frena la pestaña oculta y MediaPipe deja de ver gestos. Navegador configurable con `DESKTOP_BROWSER` (default `chrome`); si falla, abre el navegador predeterminado.
- La verificación de apps es por **presencia** del proceso: si el Bloc de notas ya estaba abierto, da `verified: true` igual.
- El tiempo reportado es hasta **detectar** la ventana. Cada lectura de ventanas tarda ~0,9 s (PowerShell + UI Automation), así que la apertura real es antes.

## Tarea "Ver fotos": donde Jev decide de verdad

**Apagada en la demo** porque las imágenes son de relleno: se prende con `"photos": { "enabled": true }` en `data/desktop-profile.json` (default `PHOTOS_ENABLED` en `catalog.ts`). Prendida, `actionId: "photos"` sigue el ciclo **observar → Jev elige → validar → abrir → verificar**:

1. Lista las subcarpetas de `data/demo-fotos/` (solo lectura, dentro del repo, sin `..` ni rutas absolutas).
2. Jev `choice` con esas carpetas como criterios y el `goal` de la tarea como estado.
3. La respuesta tiene que estar entre lo observado (si no, `NOT_ALLOWED`). Con confianza baja no adivina: abre la carpeta con todos los álbumes.
4. Filtro de seguridad `noul`. Si Jev no responde, falla (`PROVIDER_ERROR`): sin Jev no hay quién elija.
5. Abre la carpeta en el Explorador y verifica que aparezca una ventana con ese nombre.

Probado en Windows 11 (proveedor mock): "Ver las fotos del viaje a Mar del Plata" → `mar-del-plata-2024`, ventana a los 2,1 s; "Mostrame el cumple de Laura" → `cumple-de-laura`, 2,0 s.

**El `goal` es la clave de la integración:** desde el menú "← acciones" llega el genérico ("Ver las fotos de un viaje o de la familia") y Jev, sin pistas, abre todos los álbumes. Si el LLM (Integrante 2) propone una opción `DESKTOP_ACTION` con `actionId: "photos"` y `goal: "Ver las fotos del viaje a Mar del Plata"`, Jev abre ese álbum. No hace falta cambiar contratos.

## Visor de fotos con la mirada: propuesta para el Integrante 4

Con `"photos": { "enabled": true, "mode": "viewer" }` en el perfil, la tarea "Ver fotos" no abre nada encima del comunicador: Jev elige el álbum, se valida contra los existentes y la tarea termina con la elección disponible. **Mostrar y recorrer las fotos es de la UI.** Mi parte está hecha y probada por HTTP; no hace falta cambiar contratos.

**Endpoints (solo lectura, por id; un id que no está en el listado da 404):**

| Ruta | Respuesta |
| --- | --- |
| `GET /api/desktop/tasks/:id/selection` | `{ "kind": "album", "albumId": "mar-del-plata-2024", "label": "mar del plata 2024", "provider": "jev", "confidence": 0.92 }` · `albumId: null` si Jev no estuvo seguro · 404 si la tarea no eligió |
| `GET /api/desktop/albums` | `{ "albums": [{ "id": "mar-del-plata-2024", "label": "mar del plata 2024", "photoCount": 2, "coverId": "mar-del-plata-2024-1.bmp" }] }` |
| `GET /api/desktop/albums/:album/photos` | `{ "albumId": "...", "photos": [{ "id": "mar-del-plata-2024-1.bmp", "index": 1, "url": "/api/desktop/albums/mar-del-plata-2024/photos/mar-del-plata-2024-1.bmp" }] }` |
| `GET /api/desktop/albums/:album/photos/:photo` | La imagen (`image/jpeg`, `png`, `bmp`, `gif`, `webp`) |

**Flujo propuesto para la UI (sin tocar contratos):**

1. Tarea `photos` en `SUCCEEDED` → pedir `/selection`.
2. Con `albumId`: pedir sus fotos y mostrar la primera a pantalla completa, con "3 de 12".
3. Sin `albumId` (Jev dudó): mostrar los álbumes de a 2 con su portada; ←/→ elige y parpadeo largo confirma. **Así se refina en vez de adivinar.**
4. En el visor: **←** anterior, **→** siguiente, **↑** volver al comunicador (Escuchando).

Decisión del Integrante 4: si el visor es una fase nueva de la máquina de estados (`AppPhase`, contrato) o un estado local de la UI mientras dura `Completed`. Lo segundo no toca contratos.

Para la demo hacen falta fotos reales (con permiso de quien aparece) en `data/demo-fotos/` y prender `photos.enabled`.

## Refinamiento progresivo: limitar lo visible, no lo que se puede pedir

Si el objetivo es "Ver las fotos del viaje" y hay dos viajes parecidos, Jev no elige arbitrariamente ni se abre todo. La regla (`refinement.ts`, pura) decide así:

- **Decide sola** solo si Jev está seguro (≥ `JEV_MIN_CONFIDENCE`) **y** le saca al menos 0,15 a la segunda opción.
- Si no, **pregunta con las 2 más probables** (las que entran en pantalla) y dice cuántas quedan detrás de "otras".
- **"Otras"** descarta lo mostrado **solo en esta sesión** (viaja en el pedido, no se guarda en el historial) y trae las 2 siguientes, renormalizando lo que queda.
- Si Jev no responde, no decide nada: ofrece opciones en orden alfabético (`provider: "none"`).

**Endpoint para la UI:** `POST /api/desktop/refine/albums` con `{ "goal": "Ver fotos", "rejected": ["bariloche-2023"] }`:

```json
{ "kind": "ask", "reason": "low_confidence", "remaining": 1, "provider": "jev",
  "options": [{ "id": "bariloche-2023", "label": "bariloche 2023", "score": 0.33 }, { "id": "cumple-de-laura", "label": "cumple de laura", "score": 0.33 }] }
```

También puede venir `{ "kind": "decided", "id": "...", "label": "...", "confidence": 0.71 }` o `{ "kind": "none_left" }`. Lo que la persona elige entre las 2 opciones ya es su decisión explícita: la UI abre ese álbum sin volver a preguntarle a Jev. La tarea `photos` en modo visor también deja estas 2 opciones en `/selection` (`options`, `remaining`) cuando Jev duda.

Probado por HTTP (proveedor mock): "Ver las fotos del cumple de Laura" → decide `cumple-de-laura`; "Ver fotos" → ofrece 2; "otras" con esas 2 descartadas → propone la que queda.

## Catálogo configurable (`data/desktop-profile.json`)

Capacidades, no apps de una persona. Lo personal va en el perfil, no en el código:

```json
{
  "photos": { "enabled": false, "root": "data/demo-fotos" },
  "music": { "root": "data/demo-musica", "playlist": "lista.m3u" },
  "news": { "topic": "noticias de hoy" },
  "launchers": { "whatsapp": true, "youtube": true, "notes": true, "calculator": true }
}
```

- El servidor valida campo por campo: carpetas solo dentro de `data/` y sin `..`, nombres de archivo simples, tema con letras, números y espacios. Lo inválido vuelve al valor de demo con un aviso en la consola.
- **Capacidades completas** (`completes: true`): la persona termina sola (música local y sus controles). **Lanzadores** (WhatsApp, YouTube, notas, calculadora): abren y después hace falta teclado o mouse. Quedan por compatibilidad, con menos prioridad.
- Los ids que usan otros módulos (`music`) no cambiaron. `racing` ya no existe: ahora es `news`.
- La música de `data/demo-musica/` es sintetizada (sin derechos de autor). Se puede reemplazar por archivos propios y una `lista.m3u`.

## Control multimedia: se completa entero con la mirada

Criterio: al terminar, ¿la persona consiguió algo que antes tenía que pedirle a otra persona? "Pausá", "pasá el tema" y "bajá el volumen" lo cumplen.

- Teclas multimedia de Windows (reproducir/pausar, siguiente, volumen). Actúan sobre lo que esté sonando (Spotify, YouTube, reproductor) **sin sacarle el foco a la app de mirada** ni pedir mouse. Probado en Windows 11: ~1,1–1,3 s.
- **Disponibles según el contexto, por regla y no por Jev:** solo aparecen si en las últimas 2 h se abrió música o videos con éxito; en ese caso van primeras y "Poner música" baja de prioridad.
- No consultan a Jev: son locales y se deshacen con la misma tecla. Jev se reserva para lo que una regla no resuelve, como elegir un álbum a partir de lo que pidió la persona.
- Pausar/seguir se **verifica** con el estado de Windows (`Playing` ↔ `Paused`). Siguiente y volumen quedan con `verified: false`: Windows no informa el efecto, y no se inventa.

## Qué decide Jev y qué decide una regla

| Regla determinista | Jev |
| --- | --- |
| Qué está permitido (catálogo) | Pasar una intención en lenguaje natural a un parámetro entre opciones observadas (álbum) |
| Qué está disponible según el estado (controles de música solo si suena algo) | Ordenar acciones cuando el contexto es difuso (hora + últimas acciones) |
| Acciones triviales y reversibles (teclas multimedia) | Segunda opinión de seguridad cuando se abre algo |

## Ejecutor (C3)

- Checkpoint de pausa y cancelación **después de cada consulta a Jev**: ↑ mientras Jev piensa no abre nada.
- Cuenta regresiva de 2 s antes de abrir ("Abriendo en 2…", "Abriendo en 1…"), con checkpoint en cada segundo: ↑ durante la cuenta no abre nada. Las teclas multimedia no la usan: se deshacen con la misma tecla.
- Límite de tiempo activo por tarea: 20 s (`TIMEOUT`). Las pausas (cara tapada) no cuentan.
- Si Jev no responde, la acción del catálogo se ejecuta igual y la traza lo dice. Si Jev tenía que elegir el álbum, falla (`PROVIDER_ERROR`): no se adivina.

## Pendientes y avisos para el equipo

- `ThinkPad.mjs` obliga a usar dry-run: con ese lanzador no se abre nada de verdad. Para la demo real: `npm run dev` con `DESKTOP_DRY_RUN=false`, o agregarle un modo real (Integrante 4).
- Spotify Web sin sesión iniciada no reproduce: dejar Chrome logueado en la ThinkPad.

## Cómo probar Jev real en la notebook de la demo

La clave de TypeSafe vive solo en el `.env` de la máquina que corre el servidor. No se pega en el grupo ni se commitea.

1. `git pull` y `npm install` dentro de `Ship-BA`.
2. `Copy-Item .env.example .env` y `notepad .env`: `DECISION_PROVIDER=jev`, `TYPESAFE_API_KEY=<clave>`, `JEV_MODEL=jev-latest`, `DESKTOP_ENABLED=true`, `DESKTOP_DRY_RUN=false`.
3. `npx tsx src/modules/desktop-execution/providers/jev-probe.ts 5`: lista modelos, decisiones, confianza y latencias. Anotar el resultado arriba en "Latencias". `HTTP 401` = clave mal; error de modelo = poner en `JEV_MODEL` uno de los listados.
4. `npm run dev` (no `node ThinkPad.mjs --iniciar`: obliga a dry-run). En `http://localhost:8787/api/health` tiene que decir `"decision": "jev"` y `"desktop": "enabled"`.
5. En Chrome, `http://localhost:5173`: **←** acciones, elegir con ←/→, **Espacio** confirma. "Poner música" tiene que sonar y el panel mostrar "Jev: … confianza X%". **↑** durante la cuenta regresiva cancela; **F** simula perder la cara (pausa).

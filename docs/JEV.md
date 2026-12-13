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
| Poner música | `Start-Process chrome --new-window <url>` (PowerShell, URL por variable de entorno) | Aparece una ventana **nueva** con "Spotify" en el título (UI Automation) | 5 de 5; ventana detectada a los 1,4 a 2,9 s |
| Noticias de Racing | Igual | Título con "Racing" | OK (antes fallaba: `cmd` cortaba la URL en `&`) |
| Calculadora | `Start-Process calc` | Proceso `CalculatorApp.exe` | OK |
| Escribir una nota | `Start-Process notepad` | Proceso `notepad.exe` | OK (antes se colgaba 8 s: el Bloc de notas de Windows 11 hereda los pipes) |

- **Ventana nueva, nunca pestaña nueva:** si Spotify abre en la ventana de la app, Chrome frena la pestaña oculta y MediaPipe deja de ver gestos. Navegador configurable con `DESKTOP_BROWSER` (default `chrome`); si falla, abre el navegador predeterminado.
- La verificación de apps es por **presencia** del proceso: si el Bloc de notas ya estaba abierto, da `verified: true` igual.
- El tiempo reportado es hasta **detectar** la ventana. Cada lectura de ventanas tarda ~0,9 s (PowerShell + UI Automation), así que la apertura real es antes.

## Tarea "Ver fotos": donde Jev decide de verdad

**Apagada en la demo:** `PHOTOS_ENABLED = false` en `catalog.ts`, porque las imágenes son de relleno. Con el flag en `true`, `actionId: "photos"` sigue el ciclo **observar → Jev elige → validar → abrir → verificar**:

1. Lista las subcarpetas de `data/demo-fotos/` (solo lectura, dentro del repo, sin `..` ni rutas absolutas).
2. Jev `choice` con esas carpetas como criterios y el `goal` de la tarea como estado.
3. La respuesta tiene que estar entre lo observado (si no, `NOT_ALLOWED`). Con confianza baja no adivina: abre la carpeta con todos los álbumes.
4. Filtro de seguridad `noul`. Si Jev no responde, falla (`PROVIDER_ERROR`): sin Jev no hay quién elija.
5. Abre la carpeta en el Explorador y verifica que aparezca una ventana con ese nombre.

Probado en Windows 11 (proveedor mock): "Ver las fotos del viaje a Mar del Plata" → `mar-del-plata-2024`, ventana a los 2,1 s; "Mostrame el cumple de Laura" → `cumple-de-laura`, 2,0 s.

**El `goal` es la clave de la integración:** desde el menú "← acciones" llega el genérico ("Ver las fotos de un viaje o de la familia") y Jev, sin pistas, abre todos los álbumes. Si el LLM (Integrante 2) propone una opción `DESKTOP_ACTION` con `actionId: "photos"` y `goal: "Ver las fotos del viaje a Mar del Plata"`, Jev abre ese álbum. No hace falta cambiar contratos.

## Control multimedia: se completa entero con la mirada

Criterio: al terminar, ¿la persona consiguió algo que antes tenía que pedirle a otra persona? "Pausá", "pasá el tema" y "bajá el volumen" lo cumplen.

- Teclas multimedia de Windows (reproducir/pausar, siguiente, volumen). Actúan sobre lo que esté sonando (Spotify, YouTube, reproductor) **sin sacarle el foco a la app de mirada** ni pedir mouse. Probado en Windows 11: ~1,1–1,3 s.
- **Disponibles según el contexto, por regla y no por Jev:** solo aparecen si en las últimas 2 h se abrió música o videos con éxito; en ese caso van primeras y "Poner música" baja de prioridad.
- No consultan a Jev: son locales y se deshacen con la misma tecla. Jev se reserva para lo que una regla no resuelve, como elegir un álbum a partir de lo que pidió la persona.
- `verified: false`: Windows no informa el efecto de la tecla, y no se inventa.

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

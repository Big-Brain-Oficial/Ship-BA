# Tareas por integrante

Prioridades: **P0** imprescindible · **P1** deseable · **P2** solo si sobra tiempo. No se toca un P1 con un P0 abierto.
✅ = hecha y en `main`. Lo que falta de cada uno está debajo de su tabla (revisado el 13/12 sobre `main` y las ramas en GitHub).
Cada tarea termina cuando cumple su criterio de aceptación **y** `npm run check` sigue en verde.

## Hitos del equipo

| Hora | Hito | Cómo se verifica |
| --- | --- | --- |
| 14:40 | Esqueleto, contratos y tareas listos (este repo) | `npm run check` y `npm run simulate` en verde |
| 15:45 | Cada módulo anda solo, con mocks en lo que no es suyo | Cada uno muestra su criterio P0 principal |
| 16:30 | Primera integración: los dos flujos con piezas reales | Merge de las 4 ramas a `main`; demo sin mocks en lo que ya esté |
| 17:15 | Todo el P0 andando de punta a punta | Guion de `DEMO.md` completo 3 veces seguidas |
| 17:30 | **Congelamiento**: solo arreglos y estabilidad | — |
| 18:00 | Demo ensayada, video de respaldo grabado, docs listas | — |
| 18:15 | Repo verificado y entrega preparada | Clon limpio + `npm install` + `npm run dev` anda |
| 18:30 | Entrega | — |

Si un hito no se llega, el Integrante 4 recorta alcance en este orden: P2 → Jev en el ranking → voz clonada → tarea de escritorio con aplicación (queda solo URL). **Nunca** se recorta: gestos, confirmación, respuestas del LLM, voz, cancelar.

## Integrante 1 · Eye Tracking · `feat/eye-tracking`

Depende de: nadie. Entrega a: Integrante 4 (eventos según `GestureEvent`).

| # | Prioridad | Tarea | Criterio de aceptación |
| --- | --- | --- | --- |
| A1 | P0 | MediaPipe andando con `VITE_GESTURE_SOURCE=mediapipe` (`mediapipe-source.ts`) | Cámara a 25 fps o más en la notebook de la demo; barras de señales en el panel de pruebas que se mueven con los ojos |
| A2 | P0 | Confirmar el signo de "horizontal" y ajustar umbrales | 10 de 10 aciertos por gesto con la persona sentada en la silla de la demo; ≤ 1 gesto falso en 2 minutos mirando la pantalla |
| A3 ✅ | P0 | Pantalla de calibración de 20 s (`calibration.ts` + `CalibrationScreen.tsx`) | Al terminar guarda umbrales en localStorage y mejora A2 con otra persona |
| A4 | P0 | `FACE_LOST` / `FACE_FOUND` estables | No titila: 500 ms sin cara para perderla; la ejecución se pausa sola al taparse la cara |
| A5 | P1 | Anillo de progreso del gesto (`detector.progress`) expuesto para la UI | Se ve llenarse mientras se sostiene la mirada |
| A6 | P1 | Cámara grande con la malla de los ojos para el proyector | El jurado ve la detección |
| A7 | P2 | Respaldo con posición del iris (landmarks 468 y 473) | Mejora A2 con luz mala |

**Hecho de A2**

- [x] Tiempos nuevos: mirada sostenida 600 ms, parpadeo largo 700 ms, pausa entre gestos 900 ms.
- [x] Un gesto se descarta si hay un hueco entre cuadros. Hoy el límite es 60 ms y **hay que subirlo a ~150 ms**: una caída a 18 fps corta el gesto.
- [x] `setThresholds(t)` ajusta los umbrales en vivo, sin recargar.

**Falta**

- [ ] **A2**: confirmar con una persona el signo de "horizontal" y medir 10 de 10 por gesto y ≤ 1 gesto falso en 2 minutos. Con menos de ~17 fps el límite de 60 ms no deja salir ningún gesto: medir fps primero.
- [ ] **A1**: barras, umbrales y fps en el panel "Diagnóstico ocular" (oculto en `?demo`). Gastón midió 27 fps de promedio, con caídas a 18. Falta confirmarlo en la notebook de la demo.
- [ ] **A3, para cerrar**: probar la calibración guiada (ya en `main`, dura unos 35 s) con una persona y comparar A2 antes y después.
- [ ] **A3 · "arriba" débil** (decidido: se deja así hasta tener las cejas): si el umbral calculado queda por debajo de 0,15, la calibración pone el de fábrica (0,4). El 0,021 para UP es un valor medido con una persona en la notebook de integración, así que hoy, después de calibrar, esa persona no llega a "arriba" con la mirada. Respaldo: tecla ↑. Ajustar el mínimo cuando esté lo de las cejas.
- [ ] **A3 · cejas**: el respaldo "subir las cejas" está en la pantalla pero deshabilitado. Falta que `mediapipe-source.ts` mande `brow` (`browInnerUp`) en las señales y lo use como `up` cuando `loadUpSource()` dé `"brow"`.
- [ ] **A4**: los 500 ms de espera están en `main` y con tests; falta probar con la cámara que al taparse la cara pausa la ejecución.
- [ ] **A5**: `progress(now)` ya está en la fuente y lo usa el anillo; falta verlo con una persona.
- [ ] **A6, A7**: sin empezar.

## Integrante 2 · Communication · `feat/communication`

Depende de: nadie. Entrega a: Integrante 4 (`IntentOption` SPEAK, voz).

| # | Prioridad | Tarea | Criterio de aceptación |
| --- | --- | --- | --- |
| B1 | P0 | LLM real (`LLM_PROVIDER=openai`, compatible con /chat/completions) | 4 opciones en JSON, distintas en intención, en rioplatense; menos de 1,5 s en 8 de 10 pedidos |
| B2 | P0 | Afinar `prompt.ts` con 20 preguntas reales (incluidas las de `DEMO.md`) | Ninguna opción inventa datos médicos; las 2 primeras son las más probables |
| B3 | P0 | Voz a texto Web Speech es-AR con `VITE_TRANSCRIBER=webspeech` | Detecta fin de frase; no se transcribe a sí mismo mientras habla; ignora frases de 1 palabra salvo que terminen en "?" |
| B4 | P0 | Voz del navegador: elegir la mejor voz en español disponible en la notebook de la demo | Se entiende en el lugar, con ruido |
| B5 | P1 | "Otras" con `rejected`: la segunda tanda no repite | Verificado con 5 preguntas |
| B6 | P1 | Perfil de Juan completo (`profile.ts`) | Las respuestas suenan a él |
| B7 | P2 | Voz clonada ElevenLabs (`TTS_PROVIDER=elevenlabs`) con prefetch | Grabación de 1 a 2 min con consentimiento escrito; confirmación → voz en menos de 0,3 s |

**Falta** (código en `main`; las mediciones de B1 y B2 son las que informó el Integrante 2)

- [ ] **B1**: medido con Gemini, 20 de 20 pedidos bajo 1,5 s. Falta cargar clave y modelo en el `.env` de la notebook de la demo y repetirlo ahí.
- [ ] **B2**: prompt afinado con 20 preguntas reales. Falta que Juan o el equipo revisen las respuestas.
- [ ] **B3**: ya no se escucha a sí mismo e ignora muletillas. Falta probarlo con micrófono y ruido.
- [ ] **B3 · frases de 1 palabra** (decidido): aceptarlas si terminan en "?" ("¿Comiste?") e ignorar las sueltas sin signo. Hoy `speech-gate.ts` acepta todas salvo muletillas. Antes de cambiarlo, ver en Chrome si Web Speech manda el "?": si no lo manda, la regla descartaría también "¿Comiste?" hablado.
- [ ] **B4**: elegir la voz en la notebook de la demo y escucharla en el lugar. La de Gemini ya está conectada: `TTS_PROVIDER=gemini` y `GEMINI_API_KEY` en `.env`; falta probarla con una clave real.
- [ ] **B5**: filtra las opciones rechazadas; falta verificar con 5 preguntas.
- [ ] **B6**: revisar con Juan el perfil de `profile.ts`.
- [ ] **B7**: faltan voz clonada, clave, consentimiento escrito y medir los 0,3 s.

## Integrante 3 · Jev y escritorio · `feat/desktop-agent`

Depende de: nadie. Entrega a: Integrante 4 (`ExecutionEvent` por SSE, opciones de acciones).

| # | Prioridad | Tarea | Criterio de aceptación |
| --- | --- | --- | --- |
| C1 | P0 | Clave de TypeSafe y `DECISION_PROVIDER=jev` | `choose` y `yesNo` responden en la notebook; latencia anotada en el log |
| C2 | P0 | Elegir el sistema operativo de la notebook que presenta y una tarea real | Con `DESKTOP_DRY_RUN=false`, "Poner música" abre Spotify Web en menos de 3 s después de la cuenta regresiva de 2 s, 5 de 5 veces |
| C3 | P0 | Cancelar y pausar con la tarea real | ↑ antes de abrir no abre nada; tapar la cara pausa y el parpadeo largo reanuda |
| C4 | P0 | Paso de verificación que funcione en ese sistema operativo | `result.verified` correcto para una app (Notas o Calculadora) |
| C5 | P1 | `scripts/seed-history.ts` con historial de ejemplo para la demo | El panel muestra "usada N veces" y "suele usarla a esta hora" |
| C6 | P1 | Jev reordena las opciones con contexto (hora + últimas acciones + última pregunta) | La razón "Jev 0.xx" aparece en el ranking |
| C7 | P2 | Verificar con captura de pantalla (asset de imagen + `noul`) | Header `TypeSafe-Danger-Zone-Images: true` |

**Falta** (código en `main`; las pruebas en Windows son las que informó el Integrante 3 en `docs/JEV.md`)

- [ ] **C1**: no hay clave de TypeSafe, todo corre con decisión **mock**. Con la clave: `npx tsx src/modules/desktop-execution/providers/jev-probe.ts 5` y anotar latencias en `docs/JEV.md`.
- [ ] **C2**: "Poner música" abrió 5 de 5 en su Windows 11. Falta repetirlo en la notebook que presenta, con `DESKTOP_DRY_RUN=false` y Spotify con sesión iniciada.
- [ ] **C3**: pausa y cancelación verificadas en modo simulado. Hay cuenta regresiva de 2 s antes de abrir y ↑ en ese tiempo no abre nada. Falta probarlo con la tarea real.
- [ ] **C4**: verificación por ventana o proceso hecha. Falta probarla en la notebook que presenta.
- [ ] **C5**: crear `scripts/seed-history.ts` (no existe).
- [ ] **C6**: Jev suma hora y últimas acciones; falta sumar la última pregunta y ver "Jev 0.xx" con la clave real.
- [ ] **C7**: sin empezar.
- [ ] **Ver fotos**: fuera del catálogo de la demo (`PHOTOS_ENABLED = false` en `catalog.ts`). Para volver a mostrarla hacen falta fotos reales, con permiso de quienes aparecen.

## Integrante 4 · Product Core · `feat/product-core`

Depende de: todos (con mocks hasta que lleguen). Es quien integra y presenta.

| # | Prioridad | Tarea | Criterio de aceptación |
| --- | --- | --- | --- |
| D1 | P0 | Congelar contratos a las 14:40 (`git tag contracts-v1`) | Los 4 confirmaron en el grupo |
| D2 | P0 | Integraciones a las 15:45, 16:30 y 17:15 | `main` con `npm run check` en verde después de cada merge |
| D3 ✅ | P0 | Interfaz para proyector: modo demo (panel oculto), textos grandes, estados claros | Se lee desde 4 metros |
| D4 ✅ | P0 | Cancelar en todas las fases; volver siempre a Escuchando | Recorrido de `DEMO.md` sin quedar trabado |
| D5 | P0 | Guion, ensayo y video de respaldo (`DEMO.md`) | 3 ensayos seguidos sin fallas antes de las 18:00 |
| D6 ✅ | P1 | Métricas en pantalla (pregunta → opciones, palabras por minuto) | Visibles en la demo |
| D7 | P1 | Animaciones y pulido visual | — |

**Falta**

- [ ] **D1**: el tag `contracts-v1` existe; falta que los 4 confirmen en el grupo.
- [ ] **D2**: las 5 ramas están integradas en `main`. Falta la integración final de las 17:15 con los arreglos que suban.
- [ ] Sumar `DESKTOP_BROWSER` (navegador para abrir las acciones, por defecto `chrome`) a `.env.example`.
- [ ] **D3, para cerrar**: comprobar en el proyector que se lee desde 4 metros.
- [ ] **D5**: `DEMO.md` y `PITCH.md` están en `main`. Faltan los 3 ensayos y el video de respaldo.
- [ ] **D7**: anillo, ayuda rápida y portada del pitch en `main`; falta la revisión final en el proyector.

## Cómo integrar sin pisarse

```bash
# cada uno, en su rama
git checkout feat/<la-tuya>
npm run check && git commit -am "..." && git push

# en cada hito, el Integrante 4
git checkout main
git merge --no-ff feat/eye-tracking feat/communication feat/desktop-agent feat/product-core
npm run check && npm run simulate
git push
# y todos: git pull --rebase origin main
```

Como cada uno edita solo sus carpetas, los merges no deberían tener conflictos. Si aparece uno en `src/contracts/`, se frena y se habla.

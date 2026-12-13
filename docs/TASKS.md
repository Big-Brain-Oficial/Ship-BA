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

**Falta**

- [ ] **A1**: medir fps y mostrar las barras de señales. `node scripts/ThinkPad.mjs` genera `docs/Prueba-ThinkPad.html`, que mide fps; las barras de calibración están en `feat/calibracion`, sin mergear.
- [ ] **A2**: confirmar el signo de "horizontal" con una persona y medir los 10 de 10.
- [ ] **A3, para cerrar**: probarla con una persona (hasta ahora solo con cámara simulada, sin cara) y comparar A2 antes y después.
- [ ] **A3, para cerrar**: agregar `setThresholds(t)` a `MediaPipeGestureSource`. `App.tsx` ya lo llama si existe; sin eso hay que recargar después de calibrar.
- [ ] **A4**: esperar 500 ms sin cara antes de emitir `FACE_LOST` (hoy sale al primer cuadro).
- [ ] **A5**: exponer `progress(now)` en la fuente. El anillo ya está hecho en `feat/product-core`, sin mergear.
- [ ] **A6, A7**: sin empezar.
- La calibración ya se abre con la tecla C desde `App.tsx`: no rehacerla ni montarla en `CameraPreview`.

## Integrante 2 · Communication · `feat/communication`

Depende de: nadie. Entrega a: Integrante 4 (`IntentOption` SPEAK, voz).

| # | Prioridad | Tarea | Criterio de aceptación |
| --- | --- | --- | --- |
| B1 | P0 | LLM real (`LLM_PROVIDER=openai`, compatible con /chat/completions) | 4 opciones en JSON, distintas en intención, en rioplatense; menos de 1,5 s en 8 de 10 pedidos |
| B2 | P0 | Afinar `prompt.ts` con 20 preguntas reales (incluidas las de `DEMO.md`) | Ninguna opción inventa datos médicos; las 2 primeras son las más probables |
| B3 | P0 | Voz a texto Web Speech es-AR con `VITE_TRANSCRIBER=webspeech` | Detecta fin de frase; no se transcribe a sí mismo mientras habla; ignora frases de 1 palabra |
| B4 | P0 | Voz del navegador: elegir la mejor voz en español disponible en la notebook de la demo | Se entiende en el lugar, con ruido |
| B5 | P1 | "Otras" con `rejected`: la segunda tanda no repite | Verificado con 5 preguntas |
| B6 | P1 | Perfil de Juan completo (`profile.ts`) | Las respuestas suenan a él |
| B7 | P2 | Voz clonada ElevenLabs (`TTS_PROVIDER=elevenlabs`) con prefetch | Grabación de 1 a 2 min con consentimiento escrito; confirmación → voz en menos de 0,3 s |

**Falta** (`feat/communication` todavía no tiene commits propios en GitHub)

- [ ] **B1**: el cliente del LLM está escrito; falta probarlo con clave y modelo reales, y medir los 1,5 s.
- [ ] **B2**: probar el prompt con 20 preguntas reales.
- [ ] **B3**: no transcribirse mientras habla e ignorar frases de 1 palabra. El reinicio cuando Chrome corta ya está.
- [ ] **B4**: elegir la voz en la notebook de la demo (hoy toma la primera es-AR o español).
- [ ] **B5**: `rejected` ya llega al prompt; falta verificar con 5 preguntas.
- [ ] **B6**: revisar con Juan el perfil base de `profile.ts`.
- [ ] **B7**: servidor y prefetch escritos; faltan voz, clave, consentimiento y medir los 0,3 s.

## Integrante 3 · Jev y escritorio · `feat/desktop-agent`

Depende de: nadie. Entrega a: Integrante 4 (`ExecutionEvent` por SSE, opciones de acciones).

| # | Prioridad | Tarea | Criterio de aceptación |
| --- | --- | --- | --- |
| C1 | P0 | Clave de TypeSafe y `DECISION_PROVIDER=jev` | `choose` y `yesNo` responden en la notebook; latencia anotada en el log |
| C2 | P0 | Elegir el sistema operativo de la notebook que presenta y una tarea real | Con `DESKTOP_DRY_RUN=false`, "Poner música" abre Spotify Web en menos de 3 s, 5 de 5 veces |
| C3 | P0 | Cancelar y pausar con la tarea real | ↑ antes de abrir no abre nada; tapar la cara pausa y el parpadeo largo reanuda |
| C4 | P0 | Paso de verificación que funcione en ese sistema operativo | `result.verified` correcto para una app (Notas o Calculadora) |
| C5 | P1 | `scripts/seed-history.ts` con historial de ejemplo para la demo | El panel muestra "usada N veces" y "suele usarla a esta hora" |
| C6 | P1 | Jev reordena las opciones con contexto (hora + últimas acciones + última pregunta) | La razón "Jev 0.xx" aparece en el ranking |
| C7 | P2 | Verificar con captura de pantalla (asset de imagen + `noul`) | Header `TypeSafe-Danger-Zone-Images: true` |

**Falta** (`feat/desktop-agent` todavía no tiene commits propios en GitHub)

- [ ] **C1**: el cliente de Jev está escrito; falta probarlo con la clave real y anotar la latencia en `docs/JEV.md`.
- [ ] **C2**: confirmar la notebook que presenta y probar "Poner música" con `DESKTOP_DRY_RUN=false`, 5 de 5.
- [ ] **C3**: pausa y cancelación andan en los tests simulados; falta con la tarea real.
- [ ] **C4**: comprobar `result.verified` con Notas o Calculadora en esa notebook.
- [ ] **C5**: crear `scripts/seed-history.ts` (no existe).
- [ ] **C6**: verificar que "Jev 0.xx" aparezca en el ranking con la clave real.
- [ ] **C7**: sin empezar.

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
- [ ] **D2**: integraciones de las 15:45, 16:30 y 17:15. Al mergear `feat/product-core` hay dos cosas para resolver:
  - conflicto en `App.tsx` con la calibración;
  - `MergedGestureSource` no expone `onFeatures` (ni `setThresholds`), así que la tecla C deja de andar.
- [ ] **D3, para cerrar**: comprobar en el proyector que se lee desde 4 metros.
- [ ] **D5**: `DEMO.md` actualizado está en `feat/product-core` y `PITCH.md` en `feat/calibracion`, los dos sin mergear. Faltan los 3 ensayos y el video de respaldo.
- [ ] **D7**: pulido visual. El anillo y los estilos de ayuda rápida están en `feat/product-core`.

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

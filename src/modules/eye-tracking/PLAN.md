# Eye Tracking · Plan local para cuatro chats

**Rama de entrega** — `feat/eye-tracking`. **Alcance** — Integrante 1, P0 A1–A4. **Estado** — propuesta de implementación. Las pruebas con cámara siguen pendientes.

El chat 1 trabaja en la carpeta principal y es el único que integra, usa la cámara y publica. Los chats 2, 3 y 4 trabajan sobre copias aisladas del mismo commit. Pueden desarrollar y probar la lógica a la vez. La aceptación con hardware sigue el orden A1 → A2 → A3 → A4.

## Antes de empezar

Leé [AGENTS.md](../../../AGENTS.md), [los contratos](../../../docs/CONTRACTS.md), [las tareas del integrante 1](../../../docs/TASKS.md) y [el contrato de gestos](../../contracts/gestures.ts). Prevalece el TypeScript. En modo plan, esperá aprobación para editar.

- ThinkPad de la demo, Chrome, cámara y conexión a internet. El navegador puede descargar el modelo y WASM. Procesá las imágenes en la notebook. No envíes ni guardes video, imágenes o muestras de la cara. Persistí solo umbrales.
- Conservá `GestureSource` y `subscribe()`. Solo salen `GestureEvent` y `TrackingEvent`. Los únicos gestos son `LEFT`, `RIGHT`, `UP` y `BLINK_LONG`. Los únicos estados son `FACE_LOST` y `FACE_FOUND`. Usá tiempo monotónico para medir duraciones y milisegundos desde epoch para eventos. Confianza entre 0 y 1.
- `onFeatures` queda para diagnóstico y calibración. Conservá teclado y mocks. Sin dependencias nuevas, cambios en contratos, Core, configuración, estilos globales ni `docs/`. No crear `ConfirmedIntent`, ejecutar acciones ni llamar al LLM. A5–A7 quedan fuera de esta entrega.

## Reparto sin archivos compartidos

En la tabla, `A/` equivale a `src/modules/eye-tracking/`, `C/` a `src/components/` y los tests van en `tests/`. Cada chat edita únicamente su fila.

| Chat | Archivos propios | Entrega que puede probar por separado |
| --- | --- | --- |
| 1 · A1 e integración | `A/mediapipe-source.ts`, `A/index.ts`, `C/CameraPreview.tsx`, `gesture-source.test.ts` | Captura, barras, FPS, ciclo de vida y conexión de las otras tres entregas. |
| 2 · A2 | `A/gesture-detector.ts`, `gesture-detector.test.ts` | Detector temporal con secuencias sintéticas y reloj controlado. |
| 3 · A3 | `A/calibration.ts`, `C/CalibrationScreen.tsx`, `gesture-calibration.test.ts` | Sesión de 20 s, cálculo, validación y persistencia con muestras sintéticas. |
| 4 · A4 | `A/face-presence.ts`, `gesture-presence.test.ts` | Transiciones de presencia con histéresis, sin cámara ni temporizadores reales. |

### Chat 1 · Cámara y único punto de integración

1. Probar `start → stop → start`, permiso denegado y fallo de carga. Liberar cámara, bucle y modelo al detener o fallar. Verificar la ruta de error de `start()` además del import dinámico. El respaldo por teclado debe quedar identificado como tal.
2. Procesar una vez por cuadro de video nuevo. Contar inferencias sobre cuadros distintos por segundo, no llamadas a `requestAnimationFrame`. Mostrar `horizontal`, `up` y `blink` por `onFeatures`, con limpieza al desmontar. El espejo visual no decide el signo del detector.
3. Preparar las barras en `CameraPreview.tsx`. Coordinar con el integrante 4 su montaje en `HarnessPanel.tsx`, que le pertenece. El montaje del panel es parte de la aceptación de A1. No editarlo desde esta rama.
4. Conectar A2, A3 y A4 en ese orden, solo una vez que llegue cada entrega. Evitar imports de archivos que todavía no existen. Verificar `subscribe → unsubscribe`, eventos sin duplicados y que `stop()` corte toda emisión.

### Chat 2 · Gestos sin confirmaciones involuntarias

1. Conservar `EyeFeatures`, `Thresholds`, `GestureDetector.update(f, now)` y `setThresholds(t)`. Partir de 400 ms de mirada, 700 ms de cierre y 700 ms de espera entre gestos. Ajustar solo con mediciones. La izquierda de la persona debe tener signo negativo. El chat 1 corrige la conversión si la cámara revela el signo inverso.
2. Probar ambos lados, arriba, parpadeo natural y largo, límites temporales, prioridad del cierre, ruido, retorno al centro y espera entre gestos. Probar con cuadros a 25 y 30 FPS.
3. Una ausencia invalida la evidencia del gesto en curso al instante. Una cara ausente no equivale a volver al centro. Si faltan cuadros, no acumular ese tiempo como mirada o cierre comprobados. Documentar y probar la tolerancia elegida a saltos entre cuadros.

### Chat 3 · Calibración sin activar el producto

1. Conservar `computeThresholds`, `saveThresholds`, `loadThresholds` y la clave `hco.thresholds.v1`. Usar centro, izquierda, derecha, arriba y dos cierres largos durante 20 s, con transiciones fuera del muestreo. Probar el reloj sin esperar 20 s reales.
2. Rechazar muestras vacías, no finitas, sin cara o sin separación suficiente, y datos guardados inválidos. Conservar la calibración válida anterior o valores por defecto. Si se cancela, no guardar.
3. Interfaz interna propuesta de `CalibrationScreen` para el chat 1 — `onFeatures` con la firma actual de la fuente, `onComplete(t: Thresholds)` y `onCancel()`. La pantalla toma muestras y devuelve umbrales válidos. El chat 1 la monta desde `CameraPreview`, llama a `saveThresholds` y aplica el resultado al detector sin recargar.
4. El chat 1 inhibe `GESTURE` mientras se calibra, conserva `TRACKING` y exige volver al centro al salir. Comprobar que los dos cierres de calibración no confirmen opciones y que la ayuda por clic siga disponible.

### Chat 4 · Presencia facial estable

1. Proponer una clase interna `FacePresence` con `update(present: boolean, nowMs: number)` que devuelva `"FACE_LOST" | "FACE_FOUND" | null`. Inicializar en presencia como la fuente actual. Emitir una vez por cambio sostenido durante 500 ms. Reiniciar la espera si la señal se revierte.
2. Probar 40, 499, 500 y 501 ms, oscilaciones, pérdida prolongada, recuperación y nueva sesión. La unidad solo devuelve cambios. El chat 1 sustituye la comparación inmediata de la fuente, agrega el timestamp y publica por `subscribe()`.
3. No retrasar 500 ms el bloqueo de gestos ante una ausencia. La histéresis solo filtra el aviso al Core. Comprobar que el Core pause una ejecución simulada al perder la cara y que recuperarla sola no reanude.

## Cómo abrir los chats en PowerShell

Ejecutar una sola vez desde la raíz limpia de `Ship-BA`, después de bajar este plan. Los directorios deben estar libres. Las copias usan `HEAD` separado, sin crear ramas remotas ni compartir el índice de Git.

```powershell
if ((git branch --show-current) -ne 'feat/eye-tracking' -or (git status --porcelain)) { throw 'Revisá rama y cambios locales' }
$base = git rev-parse HEAD
foreach ($rol in 'a2','a3','a4') {
  git worktree add --detach "../eye-$rol" $base
  if ($LASTEXITCODE -ne 0) { throw "No se pudo preparar $rol" }
}
git worktree list
```

Abrí el chat 1 en `Ship-BA` y los demás en `eye-a2`, `eye-a3` y `eye-a4` respectivamente. Cada copia tiene su propio `node_modules`. Para instalar solo lo declarado usá `npm.cmd install --no-package-lock --no-save` cuando haga falta. En Node 24 se pueden ejecutar los tests puros sin instalar dependencias.

**Mensaje inicial para cada chat** — Reemplazá N por el número de la tabla.

> Leé AGENTS.md, docs/CONTRACTS.md, mi sección de docs/TASKS.md y src/modules/eye-tracking/PLAN.md. Sos el chat N. Confirmá carpeta, commit base y archivos propios. Trabajá solo tu fila en incrementos comprobables. Primero mostrame el plan corto. Después de la aprobación, probá cada incremento. Devolvé archivos, pruebas, resultados y qué falta medir. Solo el chat 1 integra y publica.

## Pruebas y entrega local

Casos reproducidos en el esqueleto inicial `1b5b53d`. Convertirlos en pruebas de regresión antes de cerrar cada tarea.

| Entrada simulada | Resultado exigido | Dueño |
| --- | --- | --- |
| Mirada izquierda sostenida, 40 ms sin cara y misma mirada sin centrar | Un solo `LEFT` | A2 |
| Ojos cerrados en 0 y 720 ms, sin cuadros intermedios | Ningún `BLINK_LONG` | A2 |
| Cinco grupos de calibración vacíos | Rechazar y preservar umbrales. Centro sin gesto. | A3 |
| Se pierde la cara durante un único cuadro de 40 ms | Ningún cambio de seguimiento | A4 |

En cada copia auxiliar, con Node 24, correr los tests y generar un parche solo con los archivos de la fila. El ejemplo es para A2. Cambiar `$rol` por `a3` o `a4` según corresponda. El control incluye archivos nuevos y preparados, y bloquea rutas ajenas.

```powershell
$rol = 'a2'
$permitidos = @{
  a2 = @('src/modules/eye-tracking/gesture-detector.ts','tests/gesture-detector.test.ts')
  a3 = @('src/modules/eye-tracking/calibration.ts','src/components/CalibrationScreen.tsx','tests/gesture-calibration.test.ts')
  a4 = @('src/modules/eye-tracking/face-presence.ts','tests/gesture-presence.test.ts')
}
if ((Split-Path -Leaf (Get-Location).Path) -ne "eye-$rol") { throw 'Carpeta equivocada' }
$archivos = @(git diff --no-renames --name-only HEAD) + @(git diff --cached --no-renames --name-only HEAD) + @(git ls-files --others --exclude-standard)
$archivos = @($archivos | Sort-Object -Unique)
if (!$archivos.Count -or ($archivos | Where-Object { $_ -cnotin $permitidos[$rol] })) { throw 'Revisá el alcance' }
node --experimental-transform-types --test "tests/gesture-*.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'Fallaron los tests' }
git add -- $archivos
if ($LASTEXITCODE -ne 0) { throw 'Revisá el índice' }
git diff --cached --check
if ($LASTEXITCODE -ne 0) { throw 'Revisá el diff' }
git diff --cached --binary --output="../eye-$rol.patch"
if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el parche' }
```

El chat 1 cierra primero su cambio de cámara con el índice limpio antes de recibir los parches. Revisa cada parche con `git apply --stat ../eye-a2.patch` y `git apply --check ../eye-a2.patch`. Si coincide con la fila y aplica limpio, usa `git apply --index ../eye-a2.patch`, conecta la pieza y revisa `git diff --cached`. Repetir para A3 y A4 por separado. Si hay conflicto, coordinar con el dueño sin sobrescribir cambios. Ejecutar `npm.cmd run check` antes de cada commit y push de implementación. No integrar en `main` desde estos chats.

## Aceptación en la ThinkPad

Solo el chat 1 levanta la aplicación. Desde la raíz, usar `$env:VITE_GESTURE_SOURCE='mediapipe'`, `$env:VITE_SHOW_HARNESS='true'` y `$env:DESKTOP_DRY_RUN='true'` en la sesión de PowerShell antes de `npm.cmd run dev`. Registrar medidas y condiciones de luz, sin imágenes.

- [ ] **A1** — Promedio ≥25 cuadros distintos procesados por segundo durante 30 s después del arranque. Las tres barras se mueven en el panel. El teclado queda identificado al probar el respaldo.
- [ ] **A2** — En la silla de la demo, 10/10 por cada uno de los cuatro gestos, anotando omisiones y duplicados. En 2 minutos de mirada normal, como máximo un gesto falso. Registrar aparte cualquier confirmación involuntaria e investigarla antes de dar por estable la demo.
- [ ] **A3** — Una segunda persona repite A2 antes y después de calibrar durante 20 s. Comparar aciertos y falsos positivos. Verificar persistencia al recargar y que cancelar no pise valores válidos.
- [ ] **A4** — Con ejecución simulada, tapar la cara durante ≥500 ms pausa una vez. Recuperar la cara no reanuda por sí solo. Verificar reanudación con un cierre largo intencional.
- [ ] **Integración** — Revisar `git diff --name-only origin/main...HEAD`, `git status --short`, `npm.cmd run check` y `npm.cmd run simulate`. Distinguir en el informe pruebas sintéticas, resultados de cámara y pendientes. Un test con mocks no acredita rendimiento físico.

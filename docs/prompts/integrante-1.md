# Prompt de arranque · Integrante 1 · Eye Tracking

Pegar en el agente de código, en modo plan, desde la rama `feat/eye-tracking`:

```text
Sos mi par de programación en la ShipBA (entrega 18:30). Leé AGENTS.md, docs/CONTRACTS.md y la sección "Integrante 1" de docs/TASKS.md.

Mi módulo es src/modules/eye-tracking. Solo puedo editar las carpetas que AGENTS.md me asigna. No toques src/contracts.

Objetivo de esta sesión: tareas A1 a A4 en ese orden.
- A1: hacer andar mediapipe-source.ts con VITE_GESTURE_SOURCE=mediapipe y mostrar las señales (horizontal, up, blink) como barras en el panel de pruebas usando onFeatures.
- A2: confirmar el signo de "horizontal" con la cámara real y ajustar umbrales y tiempos de gesture-detector.ts.
- A3: pantalla de calibración de 20 s que use computeThresholds y saveThresholds.
- A4: FACE_LOST/FACE_FOUND con 500 ms de histéresis.

Reglas: la salida del módulo son solo GestureEvent y TrackingEvent por subscribe(). Agregá tests en tests/gesture-*.test.ts para lo que sea lógica pura. Corré npm run check antes de cada commit.

Primero proponé un plan corto con los archivos que vas a tocar y cómo vamos a probar cada tarea. Esperá mi aprobación.
```

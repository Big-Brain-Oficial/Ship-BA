# Estado del equipo · ronda 1 · 15:37

`main` en `e040b02` · check: 170 en verde, 1 salteado (LLM real) · simulate: bien · `src/contracts` sin cambios.

## Por integrante

| Quién | Qué subió | Decisión | Qué le falta para su P0 |
| --- | --- | --- | --- |
| 1 · Ojos (Gastón) | `a2e60cc`: `progress(now)`, panel "Diagnóstico ocular", mínimos de seguridad al cargar umbrales viejos | **Mergeado.** El panel se veía en el proyector: lo oculté con `?demo` | Tolerar huecos de ~150 ms entre cuadros (A2) · cejas como "arriba" en `mediapipe-source.ts` (A3) · 10 intentos por gesto (A2) · tapar la cara pausa la tarea (A4) |
| 2 · Comunicación | Nada nuevo desde la integración | — | LLM con clave real en la notebook de la demo (B1) · micrófono con ruido (B3) · elegir voz en el lugar (B4) |
| 3 · Escritorio | `30b6f53`: controles de música solo donde hay teclas multimedia | **Mergeado.** Compatible con el catálogo cerrado y la cuenta regresiva | Clave de TypeSafe (C1) · acción real 5 de 5 en la notebook de la demo (C2, C3, C4) |
| 4 · Core (Tobías) | Nada nuevo desde la integración | — | Layout en pantallas de menos de 1080p (D3) · 3 ensayos y video (D5) |

## Riesgos para la demo, por gravedad

1. **"Arriba" no funciona con la mirada en la notebook de Tobías** (recorrido ~0,08, umbral 0,4): sin ayuda rápida, "otras" ni cancelar con los ojos. Salida: cejas. Respaldo: tecla ↑.
2. **Gestos cortados por caídas de fps** (27 de promedio, baja a 18): el detector reinicia con huecos de más de 60 ms.
3. **Nada real probado de punta a punta**: LLM, Jev y escritorio siguen en mock.
4. **"↑ Ayuda rápida" tapa el círculo de Escuchando** en 1366x768 y 1280x720. En 1920x1080 se ve bien.

## Qué sigue en MOCK

| Pieza | Por qué |
| --- | --- |
| LLM | Falta `LLM_API_KEY` y `LLM_MODEL` en el `.env` |
| Jev | Falta `TYPESAFE_API_KEY` |
| Escritorio | `DESKTOP_DRY_RUN=true` hasta probar en la notebook de la demo |

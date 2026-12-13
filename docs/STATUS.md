# Estado del equipo · ronda 2 · 15:47

`main` en `cd5572f` · check: 175 en verde, 1 salteado (LLM real) · simulate: bien · `src/contracts` sin cambios.

## Por integrante

| Quién | Qué subió | Decisión | Qué le falta para su P0 |
| --- | --- | --- | --- |
| 1 · Ojos (Gastón) | Nada nuevo en esta ronda (último: 15:30) | — | Tolerar huecos de ~150 ms entre cuadros (A2) · 10 intentos por gesto (A2) · tapar la cara pausa la tarea (A4) |
| Calibración (Tobías) | `000be20`: cejas (`browInnerUp`) como "arriba", sin recargar | **Mergeado.** Arreglé las barras: en modo cejas marcaban el umbral sobre la mirada | Calibrar cejas con una persona y medir 10 de 10 (A3) |
| 2 · Comunicación | Nada nuevo desde la integración | — | LLM con clave real en la notebook de la demo (B1) · micrófono con ruido (B3) · elegir voz en el lugar (B4) |
| 3 · Escritorio (Juan Ignacio) | Nada nuevo en esta ronda (último: 15:27) | — | Clave de TypeSafe (C1) · acción real 5 de 5 en la notebook de la demo (C2, C3, C4) |
| 4 · Core (Tobías) | Nada nuevo desde la integración | — | Layout en pantallas de menos de 1080p (D3) · 3 ensayos y video (D5) |

## Riesgos para la demo, por gravedad

1. **Gestos cortados por caídas de fps** (27 de promedio, baja a 18): el detector reinicia con huecos de más de 60 ms.
2. **"Arriba" con las cejas sin probar con una persona.** El código está; falta medir aciertos y falsos. Respaldo: tecla ↑.
3. **Nada real probado de punta a punta**: LLM, Jev y escritorio siguen en mock.
4. **"↑ Ayuda rápida" tapa el círculo de Escuchando** en 1366x768 y 1280x720. En 1920x1080 se ve bien.

## Qué sigue en MOCK

| Pieza | Por qué |
| --- | --- |
| LLM | Falta `LLM_API_KEY` y `LLM_MODEL` en el `.env` |
| Jev | Falta `TYPESAFE_API_KEY` |
| Escritorio | `DESKTOP_DRY_RUN=true` hasta probar en la notebook de la demo |

# Estado del equipo · ronda 5 · 15:57

`main` en `82a780b` · check: 185 en verde, 1 salteado (LLM real) · simulate: bien · `src/contracts` sin cambios.

## Por integrante

| Quién | Qué subió | Decisión | Qué le falta para su P0 |
| --- | --- | --- | --- |
| 1 · Ojos (Gastón) | Nada nuevo (último: 15:30) | Si a las 16:10 no subió los 150 ms, los hace calibración | Tolerar huecos de ~150 ms entre cuadros (A2) · 10 intentos por gesto (A2) · tapar la cara pausa la tarea (A4) |
| Calibración (Tobías) | Nada nuevo | — | Calibrar cejas con una persona y medir 10 de 10 (A3) |
| 2 · Comunicación | Nada nuevo desde la integración | **Límite 16:30** para la clave (prioridad 1) | LLM con clave de Gemini en la notebook de la demo (B1) · micrófono con ruido (B3) · elegir voz en el lugar (B4) |
| 3 · Escritorio (Juan Ignacio) | `3ff5957`: música local y catálogo por perfil · `fb80ae5` y `d0a6c36`: visor de fotos y preguntar el álbum cuando Jev duda | **Música: mergeada** (decidió Tobías), con noticias de "Racing Club". Arreglé en el merge: solo `.m3u`, `.mp3` y `.wav`, y `jev-probe.ts`. **Visor y álbumes: no se mergean.** Las fotos están apagadas, no hay pantalla que lo use y no es P0 | Clave de TypeSafe, **límite 16:30** (C1) · "Poner música" real 5 de 5 en la notebook de la demo (C2, C3) |
| 4 · Core (Tobías) | Rediseño visual en curso, **plazo 16:45** | Reviso capturas antes de mergear | Leerlo desde 4 metros en el proyector (D3) · 3 ensayos y video (D5) |

## Riesgos para la demo, por gravedad

1. **Gestos cortados por caídas de fps** (27 de promedio, baja a 18): el detector reinicia con huecos de más de 60 ms.
2. **"Arriba" con las cejas sin probar con una persona.** Falta medir aciertos y falsos. Respaldo: tecla ↑.
3. **LLM, Jev y escritorio sin probar de verdad en la notebook de la demo.** La música real anduvo en el Windows 11 de Juan Ignacio.
4. **Rediseño visual a las 16:45**, con poco margen antes del congelamiento de las 17:00.
5. **"Poner música" no sale primera si se ensayó en las últimas 2 h.** Antes de presentar, apartar `data/action-history.jsonl` (checklist de `DEMO.md`).

## Qué sigue en MOCK

| Pieza | Por qué |
| --- | --- |
| LLM | Falta `LLM_API_KEY` y `LLM_MODEL` en el `.env` |
| Jev | Falta `TYPESAFE_API_KEY` |
| Escritorio | `DESKTOP_DRY_RUN=true` hasta probar en la notebook de la demo |

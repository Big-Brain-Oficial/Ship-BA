# Estado del equipo · ronda 3 · 15:51

`main` en `b3e8bf6` · check: 175 en verde, 1 salteado (LLM real) · simulate: bien · `src/contracts` sin cambios.

## Por integrante

| Quién | Qué subió | Decisión | Qué le falta para su P0 |
| --- | --- | --- | --- |
| 1 · Ojos (Gastón) | Nada nuevo (último: 15:30) | — | Tolerar huecos de ~150 ms entre cuadros (A2) · 10 intentos por gesto (A2) · tapar la cara pausa la tarea (A4) |
| Calibración (Tobías) | Nada nuevo (cejas ya en `main`, ronda 2) | — | Calibrar cejas con una persona y medir 10 de 10 (A3) |
| 2 · Comunicación | Nada nuevo desde la integración | — | LLM con clave real en la notebook de la demo (B1) · micrófono con ruido (B3) · elegir voz en el lugar (B4) |
| 3 · Escritorio (Juan Ignacio) | `88def75`: catálogo configurable por perfil · `3ff5957`: música local en vez de Spotify | **Sin mergear: espera decisión de Tobías**, porque cambia lo que se muestra en la demo. Probado en una copia: 184 tests en verde, simulate bien, catálogo cerrado y cancelar andan | Clave de TypeSafe (C1) · acción real 5 de 5 en la notebook de la demo (C2, C3, C4) |
| 4 · Core (Tobías) | Nada nuevo (layout ya en `main`, ronda 2) | — | Leerlo desde 4 metros en el proyector (D3) · 3 ensayos y video (D5) |

## Riesgos para la demo, por gravedad

1. **Gestos cortados por caídas de fps** (27 de promedio, baja a 18): el detector reinicia con huecos de más de 60 ms.
2. **"Arriba" con las cejas sin probar con una persona.** El código está; falta medir aciertos y falsos. Respaldo: tecla ↑.
3. **Nada real probado en la notebook de la demo**: LLM, Jev y escritorio siguen en mock ahí. Juan Ignacio informa la música real andando en su Windows 11.
4. **"Poner música" sin definir** (Spotify o música local): `DEMO.md` y `PITCH.md` todavía dicen Spotify.

## Qué sigue en MOCK

| Pieza | Por qué |
| --- | --- |
| LLM | Falta `LLM_API_KEY` y `LLM_MODEL` en el `.env` |
| Jev | Falta `TYPESAFE_API_KEY` |
| Escritorio | `DESKTOP_DRY_RUN=true` hasta probar en la notebook de la demo |

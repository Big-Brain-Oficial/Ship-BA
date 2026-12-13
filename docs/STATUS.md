# Estado del equipo · ronda 10 · 17:40

**La demo es solo el diálogo** (guion en `DEMO.md`). `src/contracts` sin cambios.

**Entró en esta ronda:** `fix/arriba` (↑ pide ayuda en voz alta en el inicio y siempre trae otras respuestas), prender y apagar la escucha con la mirada, "Abrir Spotify" y música con una pista suelta.

**Último merge:** `feat/solo-dialogo`. Abre en Escuchando; el inicio y el Módulo 2 quedan ocultos, sin borrar código (`VITE_SOLO_DIALOGO=false` los muestra).
En la notebook de Tobías, `VITE_BLINK_PAUSE=true`: un parpadeo largo en Escuchando apaga y prende el micrófono.

## Plan hasta la entrega

| Hora | Qué |
| --- | --- |
| 16:30 | Corte de claves: LLM anda |
| 16:45 | Rediseño visual adentro: **hecho 16:29** |
| 17:20 | **Congelamiento**: solo arreglos |
| 17:20 a 17:45 | Ensayos con `DEMO.md` y video de respaldo |
| 17:45 | Repo verificado: clon limpio + `npm install` + `npm run dev` |
| 18:00 | Entrega |

## Funcionalidades en main

"Con persona" = alguien lo probó de verdad y lo informó. **No** incluye tests ni cámara simulada.

| Módulo | Función | Real o mock | Probado con persona |
| --- | --- | --- | --- |
| Ojos | Gestos con cámara (izquierda, derecha, arriba, parpadeo largo) | Real | En parte: Gastón midió 27 fps y falsos de "arriba". Faltan los 10 intentos por gesto |
| Ojos | Calibración guiada (tecla C) | Real | No |
| Ojos | Cejas como "arriba" | Real | No |
| Ojos | Pausa al perder la cara | Real | No |
| Ojos | Diagnóstico ocular (oculto con `?demo`) | Real | Sí, lo usó Gastón para medir |
| Ojos | Teclado de respaldo | Real | Sin confirmar |
| Comunicación | 4 respuestas del LLM | **Real** en la notebook de Tobías: `gemini-3.5-flash-lite`, 750 a 1700 ms | Sí, Tobías. Falta contar 8 de 10 bajo 1,5 s |
| Comunicación | Modelo de respaldo (`LLM_FALLBACK_MODEL=gemini-3.1-flash-lite`): entra con 503, 429 o a los 1,8 s | Real. Probado con dos 503 reales: respondió en 1,6 y 2,5 s | No |
| Comunicación | Respuestas fijas si ningún modelo responde en 3,5 s | Real | No |
| Comunicación | Micrófono (`VITE_TRANSCRIBER=webspeech`) | Real, prendido en la notebook de Tobías | No |
| Comunicación | Pausa de escucha (tecla M; con parpadeo solo si `VITE_BLINK_PAUSE=true`) | Real, parpadeo **apagado** | No |
| Comunicación | Voz del navegador | Real | Sin confirmar en el lugar |
| Comunicación | Voz de Gemini o clonada | Conectada, sin activar | No |
| Comunicación | Ayuda rápida sin internet | Real | No |
| Escritorio | Música local, con verificación y vuelta al comunicador | Real en la notebook de Tobías (`DESKTOP_DRY_RUN=false`) | Sí, Juan Ignacio en su Windows 11 |
| Escritorio | Pausar, siguiente y volumen | Real, igual que arriba | Sí, Juan Ignacio |
| Escritorio | Noticias de Racing Club y abrir apps | Real, igual que arriba | En parte, Juan Ignacio |
| Escritorio | Cuenta regresiva de 2 s y cancelar con ↑ | Real | Solo por HTTP, en modo simulado |
| Escritorio | Filtro de seguridad y orden de opciones | Reglas locales; el proveedor externo de decisiones está **simulado** | No |
| Core | Flujo completo, confirmar y cancelar | Real | Sin ensayo completo todavía |
| Core | Programa de Windows: servidor único, acceso directo e inicio automático | Real | No. Probado de punta a punta por el supervisor |
| Core | Modo proyector (`?demo`), portada, métricas, anillo y rediseño | Real | No. Verificado en Chrome en tres tamaños, con y sin `?demo` |

## Quedó afuera y por qué

| Qué | Dónde está | Por qué |
| --- | --- | --- |
| Música elegida por un proveedor externo | `40956fe`, `feat/desktop-music` | Decidido por Tobías: cambia la demo y hoy sería simulada |
| Visor de fotos con la mirada | `fb80ae5`, `feat/desktop-agent` | Función nueva grande sin pantalla hecha. Las fotos son de relleno y están apagadas en la demo |
| Preguntar qué álbum en caso de duda | `d0a6c36`, `feat/desktop-agent` | Solo sirve para el visor |
| `34fff7d` como commit suelto | `feat/desktop-agent` | Ya está en `main` como `1f4ca3c`, sin las fotos |
| Historial de ejemplo (C5), malla de ojos (A6), iris (A7), captura de pantalla (C7) | Sin empezar | No son P0 y no llegan al congelamiento |
| Voz clonada (B7) | Código en `main` | Faltan grabación, clave y consentimiento |

## Riesgos para la demo, por gravedad

1. **El micrófono toma cualquier charla cerca** y aparecen respuestas que nadie pidió. Pasó en una prueba, con voces de la sala. Pausar con `M` hasta la pregunta.
2. **Gestos sin medir con una persona**: 10 intentos por gesto, "arriba" con cejas y los huecos de 150 ms. Respaldo: teclado.
3. **Micrófono sin probar con ruido** en la notebook de Tobías (ya está en `webspeech`).
4. **Gemini da 503 seguido** y la clave tiene cuota por minuto. El respaldo lo cubre; si fallan los dos, salen respuestas fijas.
5. **↑ en Escuchando habla sin confirmar**: un "arriba" falso dice "Necesito ayuda" en voz alta. Calibrar antes.
6. **Sonido de Windows en mudo**: estuvo así a las 17:25 en la notebook de Tobías.

## Qué sigue en MOCK

| Pieza | Por qué |
| --- | --- |
| Proveedor externo de decisiones del escritorio | Clave rechazada. No se usa en la demo |

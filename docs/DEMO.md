# Demo (90 s)

Lo que el jurado tiene que ver: una persona que no puede hablar **responde una pregunta que elige el jurado** y después **hace algo sola en la compu**, todo con los ojos.

## Guion

| Tiempo | Qué pasa | Qué se dice |
| --- | --- | --- |
| 0–15 s | Pantalla de inicio, con los dos módulos | "Con ELA avanzada solo movés los ojos. Con un comunicador por mirada escribís 8 a 10 palabras por minuto; hablando, más de 150." |
| 15–25 s | Juan frente a la cámara. No hace falta que elija: la pregunta abre sola Conversar | "Juan no puede hablar. Jurado: háganle cualquier pregunta." |
| 25–45 s | Pregunta del jurado → 2 opciones → Juan mira a un lado → parpadeo largo → la notebook responde | (silencio: que se escuche la respuesta) |
| 45–55 s | Segunda pregunta; Juan mira arriba y pide otras | "Siempre puede pedir otras: la IA propone, Juan decide." |
| 55–75 s | ← inicio, → "Usar mi compu", "Poner música" → parpadeo → cuenta regresiva de 2 s → suena la música en la compu y la pantalla vuelve sola al comunicador | "Y no solo habla: también hace. Solo acciones de una lista cerrada, y nada pasa sin que Juan confirme." |
| 75–85 s | ↑ desde el inicio: se abre la ayuda urgente | "Las urgencias no dependen de internet ni de la IA." |
| 85–90 s | Cierre | "Pasamos de deletrear a conversar, y de pedir a hacer." |

## Checklist 30 minutos antes

- [ ] Notebook enchufada; Chrome actualizado; permisos de cámara y micrófono dados.
- [ ] `.env` con claves reales; `npm run dev`; `/api/health` sin mocks (o los mocks que queden, asumidos).
- [ ] En `.env`: `VITE_GESTURE_SOURCE=mediapipe` y `VITE_TRANSCRIBER=webspeech` (con `text` el micrófono está apagado y la pregunta hay que escribirla). Reiniciar `npm run dev` y hacer una pregunta hablada.
- [ ] `DESKTOP_DRY_RUN=false` y "Poner música" probada 2 veces en esta notebook. No hace falta Spotify ni internet: suena `data/demo-musica/`.
- [ ] Después del último ensayo: cerrar el reproductor y mover `data/action-history.jsonl` a otra carpeta. Si no, por 2 h el menú arranca con "Pausar o seguir" y "Poner música" no aparece primera.
- [ ] Luz de frente a Juan (aro o lámpara); nada de ventana atrás.
- [ ] Calibración hecha con Juan en la silla de la demo.
- [ ] Micrófono en pausa (`M`) hasta la pregunta del jurado: cualquier charla cerca se toma como pregunta y mueve la pantalla. `M` otra vez para escuchar.
- [ ] Micrófono apuntando al jurado; volumen de parlantes probado en el lugar.
- [ ] Celular con datos como respaldo del wifi.
- [ ] Abrir `http://localhost:5173/?demo` en el proyector y poner pantalla completa (F11). Con `?demo` el panel de pruebas y el cursor no se ven.
- [ ] Probar el respaldo de teclado una vez con la cámara andando (↑ abre la ayuda rápida).
- [ ] Probar la ayuda rápida en el lugar: dos pitidos y la frase despacio, se tiene que oír desde el jurado.
- [ ] Video de respaldo en 2 notebooks.

## Modo demo y controles ocultos

| Qué | Cómo |
| --- | --- |
| Modo proyector | `?demo` en la URL: textos grandes, sin panel ni cursor, métricas chicas arriba a la derecha |
| Portada del pitch | Con `?demo` arranca en "Hablar con los ojos". Cualquier tecla, gesto o clic la cierra **sin hacer nada más** y queda en el inicio. Para volver a verla, recargar |
| Panel de pruebas | `H` (también en modo demo, como salida de emergencia) |
| Respaldo de gestos | `←` `→` `↑` y `Espacio` (parpadeo largo). Anda **también con MediaPipe** prendido |
| Simular cara perdida | `F` (pausa una tarea en curso; otra vez `F` la vuelve a encontrar) |
| Pausar el micrófono | `M`. La pantalla dice "Escucha en pausa"; `M` o un parpadeo largo lo vuelven a prender |
| Cancelar | `↑` desde cualquier fase. En una tarea de la compu cancela en el acto, sin esperar al servidor |
| Probar el anillo sin cámara | `?demo&progress=LEFT:0.6` (`RIGHT`, `UP`, `BLINK_LONG`) |

Si la cámara no arranca (permiso, otra app usándola), la app igual levanta con el teclado y el panel lo marca como mock.

## Planes B (que nadie del público note)

| Si falla | Hacer |
| --- | --- |
| Seguimiento ocular | Un integrante fuera de cámara usa las flechas y Espacio (respaldo de teclado, activo siempre) |
| La app queda trabada en una fase | `↑`; si no alcanza, `H` → panel y recargar la página |
| Wifi | Hotspot del celular |
| LLM lento | A los 1,8 s se suma el modelo de respaldo; a los 3,5 s aparecen respuestas fijas solas |
| Voz clonada | Cae sola a la voz del navegador |
| La tarea real | `DESKTOP_ENABLED=false`: el comunicador sigue igual; se cuenta el módulo 2 con el video |
| Todo | Video de la demo |

## Preguntas probables del jurado

- **¿Esto no existe ya?** Look to Speak usa frases fijas; SpeakFaster es investigación con teclado. Acá: solo ojos de punta a punta, respuestas según la pregunta, rioplatense y acciones en la compu.
- **¿La IA no habla por él?** Nada se dice sin su confirmación; siempre puede pedir otras.
- **¿La IA puede hacer cualquier cosa en la compu?** No. Solo hay acciones de una lista cerrada, locales y reversibles, y ninguna arranca sin la confirmación de Juan. Con ↑ se cancela.
- **¿Qué pasa si se cansa o se tapa la cara?** La tarea se pausa sola.

## Preguntas de prueba para ensayar

"¿Qué querés comer hoy?" · "¿Cómo estás?" · "¿Querés un mate?" · "¿Ponemos el partido de Racing?" · "¿Te molesta la luz?" · "¿Llamo a Laura?" · "¿Querés que te cambie de posición?" · "¿Qué querés hacer el fin de semana?"

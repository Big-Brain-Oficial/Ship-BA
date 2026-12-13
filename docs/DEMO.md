# Demo (90 s)

Lo que el jurado tiene que ver: una persona que no puede hablar **responde las preguntas que elige el jurado** y **pide ayuda sola**, todo con los ojos. La demo es solo el diálogo.

## Guion

| Tiempo | Qué pasa | Qué se dice |
| --- | --- | --- |
| 0–15 s | La app abre en Escuchando. Pausar el micrófono con `M` | "Con ELA avanzada solo movés los ojos. Con un comunicador por mirada escribís 8 a 10 palabras por minuto; hablando, más de 150." |
| 15–25 s | Juan frente a la cámara. `M`: el micrófono queda escuchando | "Juan no puede hablar. Jurado: háganle cualquier pregunta." |
| 25–35 s | Pregunta del jurado → aparecen 2 respuestas | (silencio) |
| 35–45 s | Sin marcar ninguna, Juan mira arriba → aparecen **otras** respuestas | "Si ninguna le sirve, pide otras: la IA propone, Juan decide." |
| 45–60 s | Mira una respuesta y queda marcada → parpadeo largo → la notebook la dice. Si marcó la que no era, ↑ la desmarca | (silencio: que se escuche la respuesta) |
| 60–70 s | La pantalla vuelve sola a escuchar. Segunda pregunta, si hay tiempo | "Y la charla sigue, sin tocar nada." |
| 70–85 s | ↑ ayuda urgente, desde Escuchando: se oye "Necesito ayuda, vení por favor" | "Las urgencias están a un gesto y no dependen de internet ni de la IA." |
| 85–90 s | Cierre | "Pasamos de deletrear a conversar." |

## Checklist 30 minutos antes

- [ ] Notebook enchufada; Chrome actualizado; permisos de cámara y micrófono dados.
- [ ] `.env` con la clave del LLM. Abrir con el acceso directo "Hablar con los ojos" y sin `npm run dev` corriendo.
- [ ] En `.env`: `VITE_GESTURE_SOURCE=mediapipe` y `VITE_TRANSCRIBER=webspeech` (con `text` el micrófono está apagado y la pregunta hay que escribirla). Cerrar y abrir la app, y hacer una pregunta hablada.
- [ ] Sonido de Windows prendido (no en mudo) y por los parlantes que se van a usar.
- [ ] Luz de frente a Juan (aro o lámpara); nada de ventana atrás.
- [ ] Calibración hecha con Juan en la silla de la demo.
- [ ] Micrófono en pausa (`M`) hasta la pregunta del jurado: cualquier charla cerca se toma como pregunta y mueve la pantalla. `M` otra vez para escuchar.
- [ ] Micrófono apuntando al jurado; volumen de parlantes probado en el lugar.
- [ ] Celular con datos como respaldo del wifi.
- [ ] Abrir el acceso directo con el proyector conectado y comprobar que quedó en pantalla completa.
- [ ] Probar el respaldo de teclado una vez con la cámara andando (↑ en Escuchando dice el pedido de ayuda).
- [ ] Probar el pedido de ayuda en el lugar: dos pitidos y la frase despacio, se tiene que oír desde el jurado.
- [ ] Video de respaldo en 2 notebooks.

## Modo demo y controles ocultos

| Qué | Cómo |
| --- | --- |
| Modo proyector | `?demo` en la URL: textos grandes, sin panel ni cursor, métricas chicas arriba a la derecha |
| Portada del pitch | Con `?demo` arranca en "Hablar con los ojos". Cualquier tecla, gesto o clic la cierra **sin hacer nada más** y queda en Escuchando. Para volver a verla, recargar |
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
| Todo | Video de la demo |

## Preguntas probables del jurado

- **¿Esto no existe ya?** Look to Speak usa frases fijas; SpeakFaster es investigación con teclado. Acá: solo ojos de punta a punta, respuestas según la pregunta, rioplatense y acciones en la compu.
- **¿La IA no habla por él?** Nada se dice sin su confirmación; siempre puede pedir otras.
- **¿La IA puede hacer cualquier cosa en la compu?** No. Solo hay acciones de una lista cerrada, locales y reversibles, y ninguna arranca sin la confirmación de Juan. Con ↑ se cancela.
- **¿Qué pasa si se cansa o se tapa la cara?** La tarea se pausa sola.

## Preguntas de prueba para ensayar

"¿Qué querés comer hoy?" · "¿Cómo estás?" · "¿Querés un mate?" · "¿Ponemos el partido de Racing?" · "¿Te molesta la luz?" · "¿Llamo a Laura?" · "¿Querés que te cambie de posición?" · "¿Qué querés hacer el fin de semana?"

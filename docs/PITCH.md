# Pitch (90 s)

Texto para decir en voz alta, basado en el guion de [DEMO.md](DEMO.md). Ritmo: unas 2,5 palabras por segundo. Lo que va entre corchetes no se dice: es lo que pasa en pantalla.

## Guion hablado

**0:00 – 0:15 · Problema** [Pantalla de inicio]

> Con ELA avanzada, lo único que te queda es mover los ojos.
> Con un comunicador por mirada escribís ocho a diez palabras por minuto.
> Hablando, más de ciento cincuenta.
> Esa distancia es la que queremos achicar.

**0:15 – 0:25 · Presentación** [Juan frente a la cámara]

> Él es Juan. Juan no puede hablar.
> Jurado: háganle cualquier pregunta.

**0:25 – 0:45 · Primera respuesta** [Pregunta del jurado → opciones → Juan mira a un lado → parpadeo largo → la notebook responde]

> *(Silencio. Que se escuche la pregunta y la respuesta. No narrar.)*

**0:45 – 0:55 · Pedir otras** [Segunda pregunta; Juan mira arriba y aparecen otras opciones]

> Si ninguna le sirve, mira arriba y pide otras.
> La IA propone; Juan decide.

**0:55 – 1:15 · Actuar en la compu** [← inicio, → "Usar mi compu", "Poner música" → parpadeo → cuenta regresiva de 2 s → suena la música y la pantalla vuelve sola al comunicador]

> Y no solo habla: también hace.
> Entra a usar su compu, elige poner música, confirma con un parpadeo largo.
> Solo acciones de una lista cerrada, y nada pasa sin que Juan confirme.
> Y si se arrepiente, mira arriba y se cancela.

**1:15 – 1:25 · Ayuda rápida** [↑ desde el inicio: se abre la ayuda urgente]

> Las urgencias, como "me duele" o "me falta el aire", están siempre a un gesto.
> No dependen de internet ni de la IA.

**1:25 – 1:30 · Cierre**

> Pasamos de deletrear a conversar, y de pedir a hacer.

## Respuestas cortas al jurado

**¿Esto no existe ya?**
Existen comunicadores por mirada, pero se usan para deletrear o elegir frases fijas. Look to Speak usa frases armadas de antemano, y SpeakFaster es investigación con teclado. Acá todo se hace con los ojos, las respuestas se arman según la pregunta que te hicieron, en rioplatense, y además podés hacer cosas en la compu.

**¿La IA no habla por él?**
No. La IA solo propone. No se dice nada sin que Juan lo confirme con un parpadeo largo, y siempre puede pedir otras opciones. La única excepción es el pedido de ayuda: mirar arriba en el inicio lo dice al instante, con una frase fija que no arma la IA. Las opciones nunca inventan datos médicos.

**¿La IA puede hacer cualquier cosa en la compu?**
No. Solo hay acciones de una lista cerrada, locales y reversibles: nunca borra, ni envía mensajes, ni paga. Ninguna arranca sin que Juan confirme con un parpadeo largo, y mirando arriba se cancela.

**¿Cuál es el modelo de negocio?**
Para las familias es gratis. Cobramos licencias a centros de rehabilitación y fonoaudiólogas, y con el Certificado Único de Discapacidad lo cubren las obras sociales y prepagas por la Ley 24.901. A futuro, licencia por cama en terapia intensiva, para que los pacientes intubados también puedan comunicarse.

**¿Qué pasa si se cansa o se tapa la cara?**
Si deja de verse la cara, la tarea en curso se pausa sola, y un parpadeo largo la reanuda. Mirar arriba siempre cancela. Además, la calibración se repite en 20 segundos cuando cambian la luz o la postura.

**¿Cuál es el siguiente paso?**
Tres cosas, que todavía no están hechas. Una ventana flotante sobre el escritorio, para usar cualquier programa sin salir del comunicador. Saber en qué punto del monitor se mira, no solo hacia qué lado. Y una aplicación de escritorio con Electron y Whisper, para escuchar sin depender del navegador.

## Checklist de la notebook antes de presentar

1. [ ] Enchufada, Chrome actualizado y permisos de cámara y micrófono dados.
2. [ ] `.env` con las claves reales, `npm run dev` corriendo y `/api/health` sin mocks (o con los mocks que queden, asumidos).
3. [ ] `VITE_TRANSCRIBER=webspeech`, `VITE_GESTURE_SOURCE=mediapipe` y cámara a 25 fps o más.
4. [ ] Luz de frente a Juan (aro o lámpara) y ninguna ventana atrás.
5. [ ] Calibración hecha con Juan sentado en la silla de la demo: las barras de umbrales se ponen verdes con cada gesto y no solas.
6. [ ] `DESKTOP_DRY_RUN=false` y "Poner música" probada 2 veces en esta notebook; después, reproductor cerrado e historial apartado (ver checklist de DEMO.md).
7. [ ] Micrófono apuntando al jurado y volumen de los parlantes probado en el lugar.
8. [ ] Panel de pruebas oculto (`H`) y la pantalla en el proyector.
9. [ ] Hotspot del celular listo como respaldo del wifi.
10. [ ] Respaldo de teclado a mano (flechas y Espacio) y video de la demo abierto en otra notebook.

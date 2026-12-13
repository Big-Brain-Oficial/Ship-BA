# Estado del equipo · auditoría · 16:13

`main` auditado en `d05ae10` · check: 187 en verde, 1 salteado (LLM real) · simulate: bien · `src/contracts` sin cambios.
Clon limpio: `npm install`, check, simulate y build bien. Falta arrancar `npm run dev` desde el clon (17:45).

`main` es la única versión. No hay ramas fuera de `feat/*`, ni PRs, ni claves subidas. Solo `feat/desktop-agent` tiene commits fuera de `main` (ver "Quedó afuera").

## Plan hasta la entrega

| Hora | Qué |
| --- | --- |
| 16:30 | Corte de claves (falta TypeSafe) |
| 16:45 | Rediseño visual adentro |
| 17:00 | **Congelamiento**: solo arreglos |
| 17:00 a 17:30 | Ensayos con `DEMO.md` y video de respaldo |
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
| Comunicación | Respuestas fijas si el LLM tarda más de 3 s | Real | No |
| Comunicación | Micrófono (`VITE_TRANSCRIBER=webspeech`) | **Apagado** en la notebook de Tobías: está en `text` | No |
| Comunicación | Voz del navegador | Real | Sin confirmar en el lugar |
| Comunicación | Voz de Gemini o clonada | Conectada, sin activar | No |
| Comunicación | Ayuda rápida sin internet | Real | No |
| Escritorio | Música local, con verificación y vuelta al comunicador | Simulado en la notebook de Tobías (`DESKTOP_DRY_RUN=true`) | Sí, Juan Ignacio en su Windows 11 |
| Escritorio | Pausar, siguiente y volumen | Simulado, igual que arriba | Sí, Juan Ignacio |
| Escritorio | Noticias de Racing Club y abrir apps | Simulado, igual que arriba | En parte, Juan Ignacio |
| Escritorio | Cuenta regresiva de 2 s y cancelar con ↑ | Real | Solo por HTTP, en modo simulado |
| Escritorio | Decisión de seguridad y orden de opciones (Jev) | **Mock** | No |
| Core | Flujo completo, confirmar y cancelar | Real | Sin ensayo completo todavía |
| Core | Modo proyector (`?demo`), portada, métricas y anillo | Real | No. Verificado en Chrome en tres tamaños |

## Quedó afuera y por qué

| Qué | Dónde está | Por qué |
| --- | --- | --- |
| Visor de fotos con la mirada | `fb80ae5`, `feat/desktop-agent` | Función nueva grande sin pantalla hecha. Las fotos son de relleno y están apagadas en la demo |
| Preguntar qué álbum cuando Jev duda | `d0a6c36`, `feat/desktop-agent` | Solo sirve para el visor |
| `34fff7d` como commit suelto | `feat/desktop-agent` | Ya está en `main` como `1f4ca3c`, sin las fotos |
| Historial de ejemplo (C5), malla de ojos (A6), iris (A7), captura de pantalla (C7) | Sin empezar | No son P0 y no llegan al congelamiento |
| Voz clonada (B7) | Código en `main` | Faltan grabación, clave y consentimiento |

Todavía no están en ninguna rama: huecos de 150 ms (sesión de calibración) y rediseño visual (core, 16:45). Trabajo local de Gastón y del Integrante 2: preguntado por WhatsApp.

## Riesgos para la demo, por gravedad

1. **Gestos cortados por caídas de fps** (27 de promedio, baja a 18): en `main` el detector reinicia con huecos de más de 60 ms. Lo está arreglando calibración.
2. **"Arriba" con las cejas sin probar con una persona.** Respaldo: tecla ↑.
3. **Micrófono sin probar y apagado** en la notebook de Tobías. Sin él, la pregunta del jurado hay que escribirla.
4. **Escritorio sin probar de verdad en la notebook de la demo.**
5. **Rediseño visual a las 16:45**, con 15 minutos hasta el congelamiento.
6. **"Poner música" no sale primera si se ensayó en las últimas 2 h** (checklist de `DEMO.md`).

## Qué sigue en MOCK

| Pieza | Por qué |
| --- | --- |
| Jev | Falta `TYPESAFE_API_KEY`. Corte 16:30 |
| Escritorio | `DESKTOP_DRY_RUN=true` hasta probar en la notebook de la demo |

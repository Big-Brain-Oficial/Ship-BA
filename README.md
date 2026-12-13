# Hablar con los ojos

Comunicador por mirada para personas con ELA. Con 4 gestos de ojos (izquierda, derecha, arriba y parpadeo largo) la persona:

1. **Responde hablando.** La notebook escucha lo que le preguntan, un LLM propone respuestas completas, la persona elige con la mirada y la respuesta se dice en voz alta (voz genérica o clonada).
2. **Actúa en la compu.** Elige una acción (poner música, abrir WhatsApp…) que un motor de elección ordena según lo que repite, la confirma y el servidor local la ejecuta. Solo hay acciones de una lista cerrada, y se pueden pausar y cancelar. La verificación con Jev (TypeSafe) está programada pero hoy corre simulada: falta una clave válida.

Además, la **ayuda rápida** (me duele, me falta el aire, llamá a alguien…) siempre está a un gesto y a un clic, y funciona sin internet.

ShipBA 2026 · entrega 18:30.

## Arrancar

```bash
npm install
cp .env.example .env      # todo funciona sin claves: lo que falta queda en MOCK
npm run dev               # web en http://localhost:5173 + servidor local en :8787
```

Requiere Node 22.9 o más nuevo y Chrome (Web Speech y MediaPipe).

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Web (Vite) + servidor local (tsx watch) |
| `npm start` | Modo producción: compila si hace falta y sirve todo en http://127.0.0.1:8787 |
| `npm run check` | Typecheck + tests. Tiene que estar en verde antes de cada merge |
| `npm test` | Tests (máquina de estados, gestos, motor de elección, ejecutor, flujo completo) |
| `npm run simulate` | Recorre los dos módulos en la terminal, con mocks |

## Usarlo como programa de Windows

1. **Preparar** (una vez): `npm install` y completar `.env` (cámara: `VITE_GESTURE_SOURCE=mediapipe`; micrófono: `VITE_TRANSCRIBER=webspeech`).
2. **Instalar** (una vez): `powershell -ExecutionPolicy Bypass -File scripts\windows\instalar-inicio.ps1`. Crea "Hablar con los ojos" en el escritorio y en el inicio de Windows: la app se abre sola al prender la compu.
3. **Abrir**: doble clic en "Hablar con los ojos". La primera vez hay que tocar **Permitir** para la cámara y el micrófono; queda guardado.

Se cierra con `Alt+F4`. El servidor queda en la ventana minimizada "Servidor del comunicador"; si cambiás claves en `.env`, cerrá esa ventana y volvé a abrir la app. Para sacarlo del inicio: el mismo comando con `desinstalar-inicio.ps1`. Usa Chrome y, si no está, Edge. La cámara necesita internet para bajar el modelo de los ojos.

## Cómo se usa (teclado = respaldo de la mirada)

| Fase | ← | → | ↑ | Parpadeo largo (Espacio) |
| --- | --- | --- | --- | --- |
| Inicio | Conversar | Usar mi compu | Ayuda rápida | — |
| Escuchando (Conversar) | Vuelve al inicio | Frases rápidas | Ayuda rápida | — |
| Eligiendo | Resalta izquierda | Resalta derecha | Otras opciones | — |
| Confirmando | Cambia | Cambia | Otras opciones | **Dice o ejecuta** |
| Hablando / Haciendo | — | — | Corta / cancela | Reanuda si está en pausa |

En el inicio, ↑ además dice en voz alta "Necesito ayuda, vení por favor", sin confirmar: es el único caso.
Para apagar o prender el micrófono con la mirada: Usar mi compu → "Dejar de escuchar" / "Volver a escuchar". Si está apagado, un parpadeo largo también lo prende.

`F` simula perder la cara (pausa la ejecución) · `H` muestra u oculta el panel de pruebas.

## Documentación

- [docs/PLAN.md](docs/PLAN.md): plan del día, hitos y qué documento escribe quién.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): módulos, flujo, estados y decisiones.
- [docs/CONTRACTS.md](docs/CONTRACTS.md): contratos congelados entre módulos.
- [docs/TASKS.md](docs/TASKS.md): tareas por integrante, prioridades y criterios de aceptación.
- [docs/DEMO.md](docs/DEMO.md): guion de 90 s, checklist y planes B.
- [AGENTS.md](AGENTS.md): reglas para agentes de código (Claude Code, Codex, Cursor).
- [docs/prompts/](docs/prompts/): prompt de arranque en modo plan para cada integrante.

## Honestidad en la demo

Los mocks existen para desarrollar en paralelo. La interfaz marca con **MOCK** todo lo simulado (panel de pruebas). Nada simulado se presenta al jurado como real.

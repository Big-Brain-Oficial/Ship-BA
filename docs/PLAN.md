# Plan de implementación

## Estado al arrancar (14:40)

Listo y verificado: estructura, contratos, mocks, máquina de estados, orquestador, interfaz, servidor local, cliente de Jev, ejecutor con pausa y cancelación, motor de elección, 28 tests, simulación en terminal.

Falta, repartido en `docs/TASKS.md`: MediaPipe real y calibración (1), LLM real y voz a texto (2), clave de Jev y tarea real en el sistema operativo de la demo (3), integración, pulido y demo (4).

## Cómo trabaja cada notebook

1. `git clone` → `npm install` → `cp .env.example .env` → `npm run check` → `npm run dev`.
2. `git checkout feat/<rama>`.
3. Abrir el agente de código en **modo plan** y pegar el prompt de `docs/prompts/integrante-N.md`.
4. Revisar el plan que propone; aprobar; dejarlo trabajar por tareas cortas (una fila de `TASKS.md` por vez).
5. Antes de cada push: `npm run check`.

## Orden de trabajo sugerido por persona

| Integrante | 14:40–15:45 | 15:45–16:30 | 16:30–17:15 | 17:15–17:30 |
| --- | --- | --- | --- | --- |
| 1 · Ojos | A1, A2 | A3, A4 | Calibrar en el lugar con Juan; A5 | Solo arreglos |
| 2 · Comunicación | B1, B3 | B2, B4 | B5, B6 (B7 si sobra) | Solo arreglos |
| 3 · Jev | C1, C2 | C3, C4 | C5, C6 | Solo arreglos |
| 4 · Core | D1, preparar UI de demo | D2 (integración 1), D3 | D2 (integración 2), D4, D5 | Video de respaldo |

## Documentos del proyecto

| Documento | Para qué | Quién lo mantiene | Cuándo se actualiza |
| --- | --- | --- | --- |
| `README.md` | Arrancar en 2 minutos y entender el producto | 4 | A las 18:00, con capturas |
| `AGENTS.md` / `CLAUDE.md` | Reglas para los agentes: propiedad, contratos, seguridad | 4 | Si cambia una regla |
| `docs/ARCHITECTURE.md` | Módulos, flujo, estados y decisiones | 4 | Si cambia el flujo |
| `docs/CONTRACTS.md` | Contratos congelados y API HTTP | 4 (con acuerdo de los 4) | Solo con cambio de contrato |
| `docs/TASKS.md` | Tareas, prioridades, criterios | Cada uno su sección | Al terminar cada tarea (tildar) |
| `docs/DEMO.md` | Guion, checklist, planes B | 4 | Después de cada ensayo |
| `docs/PLAN.md` | Este plan | 4 | En cada hito |
| `docs/prompts/integrante-N.md` | Prompt de arranque para el agente de cada uno | Cada uno | Al empezar |
| `docs/JEV.md` (a crear por 3) | Notas reales de Jev: latencias, respuestas, límites encontrados | 3 | Durante C1 a C4 |
| `docs/PITCH.md` (opcional, a crear por 4) | Texto de los 90 s y respuestas al jurado | 4 | 17:30 |

## Riesgos que hay que resolver ya

1. **Sistema operativo de la demo**: definir hoy en qué notebook se presenta. El módulo de escritorio se prueba en serio solo ahí (C2).
2. **Clave de TypeSafe**: sin ella, Jev queda en mock. Pedirla o conseguir acceso (también está en OpenRouter y Vercel AI Gateway) antes de las 15:00.
3. **Luz del lugar**: es lo que más rompe el seguimiento. Conseguir aro de luz o lámpara.
4. **Web Speech necesita internet y Chrome**: con mal wifi, usar el hotspot. El respaldo es tipear la pregunta.
5. **Latencia del LLM**: elegir un modelo chico; si pasa de 1,5 s, cambiarlo antes que pulir el prompt.
6. **Versiones de dependencias**: si `npm install` se queja, `npm install vite@latest @vitejs/plugin-react@latest` y avisar.

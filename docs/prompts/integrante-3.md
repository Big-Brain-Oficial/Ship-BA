# Prompt de arranque · Integrante 3 · Jev y escritorio

Pegar en el agente de código, en modo plan, desde la rama `feat/desktop-agent`:

```text
Sos mi par de programación en la ShipBA (entrega 18:30). Leé AGENTS.md, docs/CONTRACTS.md, docs/ARCHITECTURE.md (sección Jev) y la sección "Integrante 3" de docs/TASKS.md.

Mi módulo es src/modules/desktop-execution (providers, adapters, executor, choice-engine, catalog, routes). Solo puedo editar las carpetas que AGENTS.md me asigna. No toques src/contracts.

Jev es el modelo System One de TypeSafe: POST https://api.typesafe.ai/v1/systemone con { model, state, questions }. Las preguntas son "choice" (criteria = objeto clave → descripción) o "noul" (probabilidad de verdadero). Docs: https://docs.typesafe.ai/api/ . Ya hay un cliente en providers/jev-provider.ts.

Objetivo de esta sesión: tareas C1 a C4 en ese orden.
- C1: probar jev-provider.ts con la clave real (DECISION_PROVIDER=jev) y anotar latencias en docs/JEV.md.
- C2: en este sistema operativo, con DESKTOP_DRY_RUN=false, que "Poner música" abra Spotify Web de forma confiable.
- C3: verificar pausa y cancelación con la tarea real.
- C4: paso de verificación (apps abiertas) que funcione en este sistema operativo para Notas o Calculadora.

Reglas duras: solo acciones del catálogo, locales y reversibles; nunca borrar, enviar ni pagar. execFile con argumentos, nunca shell. Sin ConfirmedIntent no se ejecuta nada. Si Jev falla, el motor de elección sigue con el historial. Corré npm run check antes de cada commit.

Primero proponé un plan corto con los archivos que vas a tocar y cómo vamos a probar cada tarea. Esperá mi aprobación.
```

# Prompt de arranque · Integrante 2 · Communication

Pegar en el agente de código, en modo plan, desde la rama `feat/communication`:

```text
Sos mi par de programación en la ShipBA (entrega 18:30). Leé AGENTS.md, docs/CONTRACTS.md y la sección "Integrante 2" de docs/TASKS.md.

Mi módulo es src/modules/communication (navegador) y src/modules/communication/server (servidor). Solo puedo editar las carpetas que AGENTS.md me asigna. No toques src/contracts.

Objetivo de esta sesión: tareas B1 a B4 en ese orden.
- B1: LLM real con LLM_PROVIDER=openai en server/llm.ts (API compatible con /chat/completions). Medí latencia y logueala.
- B3: voz a texto con Web Speech es-AR (transcribers.ts): fin de frase, no transcribirse mientras habla, ignorar frases de 1 palabra.
- B2: afinar prompt.ts con las preguntas de docs/DEMO.md. Escribí un script o test que corra 20 preguntas y muestre las opciones.
- B4: elegir la mejor voz en español del navegador en esta notebook.

Reglas: la salida son IntentOption de tipo SPEAK y la interfaz SpeechSynthesizer. Si el LLM falla o tarda más de 3 s, siempre hay respuestas fijas. Las urgencias usan la voz local. Claves solo en .env del servidor. Corré npm run check antes de cada commit.

Primero proponé un plan corto con los archivos que vas a tocar y cómo vamos a probar cada tarea. Esperá mi aprobación.
```

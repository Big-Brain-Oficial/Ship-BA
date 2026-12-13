# Prompt de arranque · Integrante 4 · Product Core

Pegar en el agente de código, en modo plan, desde la rama `feat/product-core`:

```text
Sos mi par de programación en la ShipBA (entrega 18:30). Leé AGENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/DEMO.md y la sección "Integrante 4" de docs/TASKS.md.

Soy dueño de src/modules/core (máquina de estados pura y orquestador), src/components, src/mocks, server/, los tests de estado y e2e, y la documentación. Los contratos (src/contracts) están congelados: solo los cambio con acuerdo de los 4.

Objetivo de esta sesión:
- D3: interfaz para proyector. Modo demo con el panel de pruebas oculto, estados clarísimos, anillo de progreso del gesto cuando el Integrante 1 lo exponga.
- D4: revisar que desde cada fase se pueda cancelar y volver a Escuchando; agregar tests a tests/state-machine.test.ts para cada caso.
- D6: métricas visibles (pregunta → opciones, palabras por minuto).
- Preparar la integración de las 15:45: checklist de qué probar cuando entren las ramas de los demás.

Reglas: la máquina de estados sigue siendo pura y testeada; la UI no llama APIs directo, todo pasa por el orquestador. Lo simulado se marca como MOCK. Corré npm run check y npm run simulate antes de cada commit.

Primero proponé un plan corto con los archivos que vas a tocar y cómo vamos a probar cada tarea. Esperá mi aprobación.
```

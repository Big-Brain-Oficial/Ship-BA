# Reglas para agentes de código

Este repo lo trabajan 4 personas en paralelo, cada una con su agente. Estas reglas evitan que se pisen.

## Antes de tocar código

1. Leé `docs/CONTRACTS.md` y `docs/TASKS.md` (tu sección).
2. Trabajá en **tu rama** y **solo en tus carpetas** (tabla de abajo).
3. En modo plan: proponé el plan y esperá aprobación antes de editar.

## Propiedad de carpetas

| Integrante | Rama | Puede editar |
| --- | --- | --- |
| 1 · Eye Tracking | `feat/eye-tracking` | `src/modules/eye-tracking/**`, `src/components/CameraPreview.tsx`, `src/components/Calibration*.tsx`, `tests/gesture-*.test.ts` |
| 2 · Communication | `feat/communication` | `src/modules/communication/**`, `src/config/profile.ts`, `tests/communication-*.test.ts` |
| 3 · Jev / Escritorio | `feat/desktop-agent` | `src/modules/desktop-execution/**`, `data/**`, `scripts/seed-*.ts`, `tests/executor.test.ts`, `tests/choice-engine.test.ts` |
| 4 · Product Core | `feat/product-core` | `src/modules/core/**`, `src/components/**` (salvo lo del 1), `src/mocks/**`, `server/**`, `tests/state-machine.test.ts`, `tests/e2e-*.test.ts`, `docs/**`, configuración raíz |

`src/contracts/**` está **congelado**. Solo el Integrante 4 lo cambia, y solo con acuerdo de los 4 (ver `docs/CONTRACTS.md`).

## Reglas duras

- `npm run check` en verde antes de cada commit que vaya a `main`.
- No agregar dependencias sin avisar en el grupo. Preferí `fetch` y APIs del navegador.
- Las claves solo en `.env` y solo en el servidor. Nunca en código del navegador ni en variables `VITE_*`.
- No borrar mocks: los demás los usan para probar. Reemplazá el mock por la implementación real detrás de la misma interfaz.
- El módulo de escritorio solo ejecuta acciones del catálogo (`catalog.ts`), locales y reversibles. Nunca borrar, enviar mensajes ni pagar.
- Ninguna acción de escritorio sin `ConfirmedIntent` (parpadeo largo o clic explícito).
- La ayuda rápida nunca depende de red ni del LLM.
- Textos de la interfaz en español rioplatense, cortos, en primera persona cuando habla la persona.

## Estilo

TypeScript estricto, ESM, imports con extensión `.ts`. Funciones puras donde se pueda (se testean en Node con `node:test`). Comentarios en español, breves.

## Comandos

```bash
npm run dev        # web + servidor local
npm run check      # typecheck + tests
npm run simulate   # flujo completo en la terminal
```

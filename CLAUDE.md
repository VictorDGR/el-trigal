# CLAUDE.md — Instrucciones para Claude Code

Este proyecto sigue **SDD (Spec-Driven Development)**.

## Antes de escribir cualquier código
1. Lee `CONSTITUTION.md` completo. Es la ley suprema.
2. Lee la spec que el usuario indique en `specs/`. Trabaja **solo** esa spec.
3. Si la spec no tiene estado `APROBADA`, no codifiques: propón cambios a la spec.
4. Si algo contradice la Constitución o es ambiguo: detente y pregunta.

## Mientras implementas
- Respeta la estructura `/shared`, `/backend`, `/frontend`.
- El cálculo de venta se importa de `/shared/src/calculo-venta.ts`. Nunca lo dupliques.
- Dinero en centavos enteros. Nada de `float` para montos.
- No agregues dependencias fuera de las listadas en la Constitución o en la spec.

## Al terminar una spec
- Ejecuta las pruebas (`npm test` en cada paquete) y deben pasar todas.
- Recorre el **Checklist de verificación** de la spec y reporta cada punto (✅ / ❌).
- Resume qué archivos creaste o modificaste.

## Orden de specs
- **Fase 1 (implementada):** SPEC-001 → SPEC-002 → SPEC-003 → SPEC-004 → SPEC-005 → SPEC-006 → SPEC-007
- **Fase 2 (Enmienda 1 de la Constitución):** SPEC-008 → SPEC-009 → SPEC-010 → SPEC-011 → SPEC-012 → SPEC-013 → SPEC-014 → SPEC-015 → SPEC-016 (despliegue, siempre la última)
- **"Siguiente spec":** abre `specs/FASE-2-PLAN.md` y redacta en BORRADOR la spec de número más bajo con estado `PENDIENTE DE REDACTAR` (sus requisitos están en su propio archivo). Muéstrala y espera: el responsable es quien la marca APROBADA.

## Comandos
- Instalar: `npm install` (en la raíz; npm workspaces)
- Base de datos: PostgreSQL 16 nativo en Windows (servicio de Windows, `localhost:5432`, usuario `postgres`, base `el_trigal`). Docker no se usa en esta PC; `docker-compose.yml` queda para el paso a la nube.
- Comprobar BD: `pg_isready -h localhost -p 5432`
- Configurar: copiar `backend/.env.example` a `backend/.env` y completar valores (en `DATABASE_URL`, si la contraseña tiene símbolos como `@ : / # %`, hay que codificarlos para URL)
- Migrar BD: `cd backend && npx prisma migrate dev`
- Aplicar migraciones ya creadas (sin preguntas): `cd backend && npx prisma migrate deploy`. Claude Code no puede usar `migrate dev` (pide una terminal interactiva): genera el SQL con `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script` en una carpeta nueva de `prisma/migrations/` y después usa `migrate deploy`.
- Datos iniciales: `cd backend && npx prisma db seed`
- Backend dev: `cd backend && npm run start:dev` (requiere `npm run build -w shared` antes)
- Frontend dev: `cd frontend && npm run dev -- --host` (proxy de `/api` a `localhost:3000`)
- Pruebas (todos los paquetes): `npm test` en la raíz
- Producción (un paso, funciona en Windows): `npm run produccion` en la raíz → compila shared, frontend y backend y arranca en modo producción (aunque `.env` diga `development`) → todo en `http://IP-LOCAL:3000`

## Versiones fijadas (motivo)
- NestJS 11 (no 12): NestJS 12 solo se distribuye como ESM y Jest no puede cargarlo en Node 22.
- TypeScript 6.0 (no 7): ts-jest requiere TypeScript < 7.
- Prisma 6.19 (no 7/8): versión estable con carga automática de `.env` y seed en `package.json`.
- `@nestjs/jwt` 11.0.2 (backend, aprobada en SPEC-002): JWT. No 12.x: solo se distribuye como ESM (mismo motivo que NestJS 11).
- `react-router` 8.5.5 (frontend, aprobada en SPEC-002): solo como librería de rutas (modo declarativo), sin modo framework ni plugin de Vite.
- `exceljs` 4.4.0 y `pdfmake` 0.3.16 (backend, Constitución §2, SPEC-007). `pdfmake` usa la fuente Roboto de su propio paquete (sin internet).
- `@fontsource/cinzel` 5.3.1 (frontend, SPEC-008 Etapa C, pedida por el responsable): fuente con serifas del logo "EL TRIGAL" (licencia OFL), autoalojada para funcionar sin internet. Solo los pesos 600 y 700 del subconjunto latino.
- `@vercel/functions` 4.0.7 (backend, aprobada en SPEC-016): `waitUntil` para enviar a Make sin hacer esperar la respuesta en Vercel. Se carga solo dentro de Vercel (import dinámico).
- `idb` 8.0.4 (frontend, aprobada en SPEC-015): envoltorio mínimo de IndexedDB para la cola de la caja local-first. Solo se usa en `frontend/src/caja/local/almacen.ts`.
- El backend usa la versión **empaquetada** de pdfmake (`pdfmake/build/pdfmake.js` + `vfs_fonts.js`), no la de Node: en Vercel, Node arranca con `--no-experimental-require-module` y `pdfkit` no puede cargar `fontkit` 3 (solo ESM). La empaquetada trae todo compilado y las fuentes Roboto dentro (SPEC-016). Por eso las pruebas generan PDFs reales; `backend/test/pdfmake-falso.ts` queda solo para el import de `pdfmake` (Node), que ya no se usa.

## Proceso para cambios visuales (pedido del responsable, 22/12/2026)
- **No tomes capturas de pantalla** (tardan mucho).
1. Implementa la etapa de diseño que toca.
2. Compila y déjala lista para verla; di el comando exacto (normalmente `npm run produccion`, que abre en `http://localhost:3000` y en el celular por `http://IP-LOCAL:3000`).
3. Da un resumen corto: qué pantallas cambiaron, qué paleta y tipografía se usaron y qué revisar en PC y en celular.
4. **Detente** y espera la confirmación del responsable.
5. Con "me gusta" o "aprobado" sigue con la siguiente etapa; si pide cambios, aplícalos y vuelve al paso 2.
- Nunca avances a la siguiente etapa de diseño sin su confirmación explícita.

## Recursos de diseño
- `diseno/` (sin ñ): imágenes de referencia visual que citan las specs.

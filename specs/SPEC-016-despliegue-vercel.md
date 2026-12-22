# SPEC-016 — Despliegue en la nube (Vercel + Neon)

**Estado:** APROBADO (lo marca APROBADA solo el responsable)
**Constitución:** Enmienda 1 — E2, E3, E11
**Depende de:** SPEC-008 a SPEC-015
**Prioridad:** RÁPIDO. Primero que funcione en la nube con lo mínimo; las mejoras quedan anotadas como "después".

## Decisiones del responsable (22/12/2026) tras revisar la documentación vigente
- **Base de datos: Supabase gratis** en lugar de Neon. Motivo: el plan gratis de Neon da 100 CU-horas al mes y la base solo se duerme tras 5 min sin uso; con las tareas cada 5 min y la caja abierta todo el día se agotaría a mitad de mes ([límites de Neon](https://neon.com/faqs/free-plan-limits-and-quotas)). Supabase gratis: 500 MB, sin tope de horas, pausa solo tras 1 semana sin uso ([precios](https://supabase.com/pricing)). Región **US East (`us-east-1`)**, junto a las funciones de Vercel (`iad1`). `DATABASE_URL` = pooler en modo transacción (puerto 6543, `?pgbouncer=true`); `DIRECT_URL` = conexión directa ([Prisma + Supabase](https://www.prisma.io/docs/orm/overview/databases/supabase)). Donde esta spec dice "Neon", léase Supabase.
- **Vercel Hobby ahora y Pro antes de usarlo con clientes reales:** el plan Hobby es solo para uso personal no comercial ([guía de uso justo](https://vercel.com/docs/limits/fair-use-guidelines)).
- **Repositorio público** en GitHub (`VictorDGR/el-trigal`): ningún secreto en el repositorio (se limpió `backend/.env.example`, que tenía el secreto real de Google); los commits usan el correo `noreply` de GitHub.
- **Dependencia aprobada:** `@vercel/functions` 4.0.7 (backend) para `waitUntil`: envío inmediato a Make después de cada cambio; cron-job.org queda como respaldo.
- NestJS en Vercel: soporte sin configuración como una sola Vercel Function ([docs](https://vercel.com/docs/frameworks/backend/nestjs)); duración máxima con Fluid compute 300 s, paquete 250 MB ([límites](https://vercel.com/docs/functions/limitations)).

## 1. Objetivo
Que El Trigal funcione en internet con HTTPS, **sin depender de que la PC del local esté encendida**, con los datos actuales migrados, la automatización de Make y el ingreso con Google funcionando.

## 2. Arquitectura de producción
| Pieza | Dónde | Nota |
|---|---|---|
| Frontend (Vite/React PWA) | Vercel, proyecto `el-trigal` (Root Directory: `frontend`) | Archivos estáticos con HTTPS |
| Backend (NestJS) | Vercel, proyecto `el-trigal-api` (Root Directory: `backend`) | Soporte zero-config de NestJS: se despliega como una sola Vercel Function desde `src/main.ts` |
| Mismo dominio | El proyecto frontend reescribe `/api/*` → proyecto backend | Para que cookies, OAuth y PWA usen un solo origen |
| Base de datos | Neon PostgreSQL (plan gratuito), región US East (la misma región que las funciones de Vercel) | `DATABASE_URL` pooled + `DIRECT_URL` directa (E2) |
| Tareas programadas | cron-job.org (gratuito) → `POST /api/tareas/*` con `Authorization: Bearer <TAREAS_SECRET>` | El cron de Vercel Hobby solo permite una ejecución por día |
| Automatización | Make.com (el mismo escenario) en modo CALLBACK | |
| Dominio | `el-trigal.vercel.app` (o el que esté libre) | Dominio propio: después |

Claude Code verifica en la documentación vigente de Vercel: la detección de NestJS en un monorepo con `npm workspaces` (y que `/shared` se compile e incluya), la duración máxima de las funciones y el tamaño máximo del cuerpo de una petición. Si el esquema de 2 proyectos no es el más simple, propone la alternativa ANTES de implementar.

## 3. Cambios de código (mínimos)
1. **Separar el frontend del backend en producción:** en Vercel el backend ya no sirve `frontend/dist` (el frontend lo sirve Vercel). Mantener el modo actual para local (`npm run produccion`).
2. **Reescritura `/api/*`** en `frontend/vercel.json` hacia la URL del proyecto backend.
3. **Prisma:** `directUrl = env("DIRECT_URL")` en `schema.prisma`; `prisma generate` en el build; migraciones con `prisma migrate deploy` usando `DIRECT_URL` (se corren desde la PC, no en cada despliegue).
4. **Tareas:** `TAREAS_LOCALES=false` en producción (sin intervalos internos). Después de crear un evento en el outbox, intentar enviarlo enseguida al terminar la respuesta (`waitUntil` de Vercel, si está disponible); el cron externo cada 5 minutos es el respaldo.
5. **Fotos:** comprimir en el navegador antes de subir (máx. 1600 px, ~300 KB) para no pasar el límite de tamaño de las funciones. El backend sigue validando.
6. **pdfmake y exceljs:** verificar que las fuentes del PDF se incluyan en el paquete de la función (por ejemplo, con `includeFiles`) y que el informe se genere dentro del tiempo máximo.
7. **Cookies y seguridad:** cookies `Secure`, CORS solo para el dominio de producción, `URL_FRONTEND` y `GOOGLE_REDIRECT_URI` de producción.
8. **PWA:** con HTTPS, verificar el Service Worker (la app abre sin conexión), la instalación ("Agregar a pantalla de inicio") y los pendientes de SPEC-015: `navigator.storage.persist()`, Web Locks y `crypto.randomUUID` en el celular.

## 4. Variables de entorno en Vercel (proyecto backend)
`DATABASE_URL` (pooled), `DIRECT_URL`, `JWT_SECRET` (nuevo, distinto al local), `NODE_ENV=production`, `TZ_NEGOCIO=America/La_Paz`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI=https://<dominio>/api/auth/google/callback`, `URL_FRONTEND=https://<dominio>`, `ADMIN_EMAILS`, `MAKE_WEBHOOK_URL`, `MAKE_WEBHOOK_SECRET`, `MAKE_ANALISIS_MODO=CALLBACK`, `MAKE_CALLBACK_SECRET` (nuevo), `TAREAS_SECRET` (nuevo), `TAREAS_LOCALES=false`.
- Los secretos nuevos los genera Claude Code y los carga con la CLI de Vercel **sin mostrarlos en el chat**. Los que vienen de cuentas del responsable (Neon, Google) los pega él en el panel de Vercel.
- Documentar todas en `backend/.env.example` (sin valores).

## 5. Tareas en cron-job.org
| Tarea | Frecuencia |
|---|---|
| `POST https://<dominio>/api/tareas/outbox` | cada 5 min |
| `POST https://<dominio>/api/tareas/cierre-automatico` | cada 15 min |
| `POST https://<dominio>/api/tareas/vencer-reservas` (o la ruta de SPEC-011) | cada 5 min |
Todas con el header `Authorization: Bearer <TAREAS_SECRET>`. Guía paso a paso para crearlas.

## 6. Google OAuth (producción)
- En Google Cloud → Credenciales: agregar el origen `https://<dominio>` y el redirect `https://<dominio>/api/auth/google/callback` (mantener los de localhost).
- Pantalla de consentimiento: pasar de "Prueba" a "En producción" para que entre cualquier cliente (permisos básicos: sin revisión de Google).

## 7. Make.com (modo CALLBACK)
- El webhook y las ramas de eventos no cambian.
- Ramas `CIERRE_DIA` y `RESUMEN_PARCIAL`: responder 200 enseguida y, al terminar la IA, **HTTP POST** a `https://<dominio>/api/cierres/{fecha}/analisis` (o `/api/resumenes/{id}/analisis`) con `X-Trigal-Secret: <MAKE_CALLBACK_SECRET>`. Docs, PDF, Word y correo siguen igual.
- Claude Code lo cambia por MCP; el responsable pega el secreto del callback en Make si las herramientas no lo permiten.

## 8. Migración de datos (el "día del cambio")
1. Al terminar el día: cerrar todos los turnos y el día en el sistema local. Confirmar que no haya ventas pendientes de sincronizar en ningún celular.
2. Detener el servidor local.
3. `pg_dump` de la base local `el_trigal` (formato custom, sin dueños ni permisos).
4. `prisma migrate deploy` en Neon (base vacía) y luego `pg_restore --data-only` de los datos, o restauración completa si es más simple; ajustar las secuencias de los IDs.
5. **Verificar conteos** tabla por tabla (local vs. Neon) con un script, y los totales de ventas por día de los últimos 7 días. Si algo no coincide, no se sigue.
6. Desde ese momento, **la nube es la única fuente de datos**. La base local queda como respaldo de solo lectura (no se vuelve a usar para vender).
7. Guardar el archivo de `pg_dump` como respaldo con fecha.

## 9. Puesta en marcha en el local
- En cada celular de caja: abrir `https://<dominio>/login`, "Agregar a pantalla de inicio" y borrar el acceso directo viejo (`http://192.168...`).
- Probar una venta real con conexión y una sin conexión (modo avión) antes de abrir al público.
- Compartir `https://<dominio>` con los clientes (portada pública + reservas).

## 10. Respaldo y vuelta atrás
- Vercel permite volver a un despliegue anterior en segundos.
- Respaldo semanal: script `npm run respaldo` que hace `pg_dump` de Neon a la PC del responsable (manual por ahora).
- Si la nube falla gravemente el día del cambio: volver a la versión local con el último respaldo (documentar los pasos).

## 11. Límites y costos (verificar en la documentación vigente y anotar aquí)
- Vercel Hobby: uso permitido (personal/no comercial; evaluar Pro si el uso es comercial), duración máxima de funciones, tamaño máximo de petición.
- Neon gratuito: almacenamiento, horas de cómputo y si la base "se duerme" (primer acceso lento).
- cron-job.org gratuito: frecuencia mínima y número de tareas.
- Make: créditos del mes con el volumen real.
- Estimar el costo mensual si se pasa a planes pagos.

## 12. Después (no bloquea el despliegue)
- Dominio propio (.com o .bo).
- Notificaciones push a la cajera con la pantalla apagada (SPEC-012).
- Respaldos automáticos.
- Plan Pro de Vercel si el uso comercial lo requiere.

## 13. Guía para el responsable
Paso a paso con lo que hace él (cuentas de GitHub, Neon, Vercel y cron-job.org; pegar las variables de Neon y Google en Vercel; Google Cloud; activar las tareas en cron-job.org; el día del cambio) y lo que hace Claude Code. En cada paso: qué hacer, dónde y cómo saber que salió bien.

## 14. Checklist final
- [ ] `https://<dominio>` abre con HTTPS en la PC y en el celular, con la PC del local **apagada**.
- [ ] Login de cajero con PIN, admin con Google y con contraseña, y cliente con Google funcionan en producción (también desde el celular).
- [ ] Cobro, carros, turnos y arqueo funcionan igual que en local; los cálculos coinciden.
- [ ] Sin conexión (modo avión) la caja cobra y sincroniza al volver; la app abre sin conexión desde la pantalla de inicio.
- [ ] Los eventos llegan a Make (fila en la hoja); el cierre del día llega con su análisis por CALLBACK y el correo con PDF y Word.
- [ ] Las tareas de cron-job.org responden 200 y sin el secreto responden 401.
- [ ] Los conteos de la migración coinciden tabla por tabla.
- [ ] El portal y las reservas funcionan, y la cajera recibe la notificación.
- [ ] La PWA se instala en el celular.
- [ ] Ningún secreto en el repo ni en el chat.
## Avance (22/12/2026) — prueba previa OK
- **Supabase** (`us-east-1`): 8 migraciones aplicadas con `DIRECT_URL` (Session pooler); 23 tablas. Base vacía hasta el día del cambio.
- **Vercel** (equipo Hobby "i am"): proyectos `el-trigal-api` (Root `backend`, NestJS, `iad1`, Node 26.x, Fluid) y `el-trigal` (Root `frontend`, Vite), conectados a `VictorDGR/el-trigal` (rama `main`; cada push despliega).
- **Variables cargadas en `el-trigal-api` (Production, cifradas):** `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `TAREAS_SECRET`, `MAKE_WEBHOOK_SECRET`, `MAKE_CALLBACK_SECRET`, `NODE_ENV`, `TZ_NEGOCIO`, `TAREAS_LOCALES=false`, `MAKE_ANALISIS_MODO=CALLBACK`, `URL_FRONTEND`. **Faltan a propósito** (día del cambio): `MAKE_WEBHOOK_URL` (así la nube no envía nada a Make antes de tiempo), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `ADMIN_EMAILS`.
- **Ajustes que pidió el despliegue:**
  1. `backend/vercel.json` sin bloque `functions` (NestJS sin configuración no lo admite) e instalación con `npm ci --include=dev` (con `NODE_ENV=production`, `npm ci` omitía `@nestjs/cli`).
  2. **PDF:** Vercel arranca Node con `--no-experimental-require-module` y `pdfkit` no puede cargar `fontkit` 3 (solo ESM) ([foro de Vercel](https://community.vercel.com/t/does-serverless-function-supports-require-esm-on-node-22/26471)). `exportar-pdf.ts` usa ahora la versión empaquetada de pdfmake (`build/pdfmake.js` + `vfs_fonts.js`): mismas fuentes Roboto, dentro del código (también resuelve incluir las fuentes en la función).
- **Prueba previa:** `https://el-trigal.vercel.app` abre (HTTP 200, PWA con `sw.js` sin caché); `/api/salud` → `{"ok":true}` directo y por el reenvío; la API lee Supabase; `/api/tareas/*` sin secreto → 401 y con secreto → 200.

## Make en producción (22/12/2026)
- `el-trigal-api` tiene `MAKE_WEBHOOK_URL` (la misma del escenario "El Trigal - Eventos"), `MAKE_ANALISIS_MODO=CALLBACK`, `MAKE_CALLBACK_SECRET` y `MAKE_WEBHOOK_SECRET` (de producción).
- **Convivencia PC + nube (temporal):** el filtro "Secreto X-Trigal-Secret" acepta el `MAKE_WEBHOOK_SECRET` de producción **O** el de `backend/.env` local. **Después del día del cambio se quita la condición del secreto local.**
- **Los dos modos a la vez funcionan**, porque cada evento trae su `modoAnalisis`:
  - Local (`RESPUESTA_DIRECTA`): Make responde con el análisis en la misma llamada (módulo 13).
  - Nube (`CALLBACK`): Make responde "ok" enseguida (módulo 11), el módulo 13 falla en silencio porque ya se respondió (manejador *Resume*) y el módulo "Devolver el análisis" hace `POST` a `urlCallback` con `X-Trigal-Secret: <MAKE_CALLBACK_SECRET>`.
  - Ese módulo solo envía si `urlCallback` empieza por `https://el-trigal.vercel.app/api/` (así el secreto nunca sale hacia otra dirección).

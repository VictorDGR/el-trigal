# SPEC-001 — Base de datos, monorepo y catálogo de panes

**Estado:** IMPLEMENTADA Y VERIFICADA
**Depende de:** —

## Objetivo
Dejar el esqueleto del proyecto funcionando: monorepo, PostgreSQL en Docker, esquema Prisma completo del MVP, datos iniciales y la lógica de cálculo de venta en `/shared` con sus pruebas.

## 1. Monorepo
- `npm workspaces` con paquetes `shared`, `backend`, `frontend`.
- `docker-compose.yml` con servicio `db` (postgres:16), volumen persistente y puerto 5432.
- `.env.example` en backend: `DATABASE_URL`, `JWT_SECRET`, `PORT=3000`, `TZ_NEGOCIO=America/La_Paz`, `ADMIN_PASSWORD_INICIAL`, `CAJERO_PIN_INICIAL`.
- Backend: NestJS vacío con `GET /api/salud` → `{ ok: true }`.
- Frontend: Vite + React + Tailwind con una pantalla "El Trigal" vacía.
- Pruebas: cada paquete tiene su script `npm test`:
  - `shared`: Vitest.
  - `backend`: Jest + Supertest (al menos una prueba de `GET /api/salud`).
  - `frontend`: Vitest con `--passWithNoTests` (todavía no hay pruebas de UI en esta spec).

## 2. Esquema Prisma (`backend/prisma/schema.prisma`)

```prisma
enum Rol            { ADMIN CAJERO }
enum ModoVenta      { CANTIDAD BOLIVIANOS }
enum MetodoPago     { EFECTIVO QR }
enum EstadoPago     { REGISTRADO_MANUAL CONFIRMADO_BANCO }
enum EstadoVenta    { VALIDA ANULADA }
enum EstadoTurno    { ABIERTO CERRADO }
enum EstadoSolicitud { PENDIENTE APROBADA RECHAZADA }

model Usuario {
  id            Int      @id @default(autoincrement())
  nombre        String
  rol           Rol
  usuario       String?  @unique   // solo ADMIN
  passwordHash  String?            // solo ADMIN
  pinHash       String?            // solo CAJERO
  activo        Boolean  @default(true)
  intentosFallidos Int   @default(0)
  bloqueadoHasta DateTime?
  creadoEn      DateTime @default(now())
}

model TipoPan {
  id                 Int     @id @default(autoincrement())
  nombre             String  @unique
  precioCentavos     Int
  vendajePorcentaje  Int     @default(0)   // 0..100
  umbralVendajeCentavos Int  @default(0)
  panesPorLata       Int
  activo             Boolean @default(true)
}

model Cliente {
  id             Int      @id @default(autoincrement())
  nombre         String
  celular        String?
  ciNit          String?
  direccionTienda String?
  creadoPorId    Int
  creadoEn       DateTime @default(now())
}

model Turno {
  id                    Int         @id @default(autoincrement())
  cajeroId              Int
  estado                EstadoTurno @default(ABIERTO)
  abiertoEn             DateTime    @default(now())
  efectivoInicialCentavos Int
  cerradoEn             DateTime?
  efectivoEsperadoCentavos Int?
  efectivoContadoCentavos  Int?
  diferenciaCentavos       Int?
  observacionCierre        String?
}

model Venta {
  id              Int         @id @default(autoincrement())
  turnoId         Int
  cajeroId        Int
  clienteId       Int?
  fechaNegocio    DateTime    @db.Date   // día en America/La_Paz
  creadaEn        DateTime    @default(now())
  totalCentavos   Int
  metodoPago      MetodoPago
  estadoPago      EstadoPago  @default(REGISTRADO_MANUAL)
  estado          EstadoVenta @default(VALIDA)
  lineas          LineaVenta[]
}

model LineaVenta {
  id                    Int       @id @default(autoincrement())
  ventaId               Int
  tipoPanId             Int
  modo                  ModoVenta
  valorIngresado        Int       // panes (CANTIDAD) o centavos (BOLIVIANOS)
  precioCentavosSnapshot Int
  vendajePorcentajeSnapshot Int
  umbralVendajeSnapshot Int
  panesPagados          Int
  panesVendaje          Int
  panesEntregados       Int
  montoCentavos         Int
}

model Carro {
  id               Int      @id @default(autoincrement())
  fechaNegocio     DateTime @db.Date
  numeroDelDia     Int      // 1, 2, 3… por fecha (todos los tipos)
  tipoPanId        Int
  latasCompletas   Int
  panesPorLata     Int
  panesUltimaLata  Int      @default(0)
  totalPanes       Int
  registradoPorId  Int
  registradoEn     DateTime @default(now())
  @@unique([fechaNegocio, numeroDelDia])
}

model SolicitudAnulacion {
  id            Int             @id @default(autoincrement())
  ventaId       Int
  solicitadaPorId Int
  motivo        String
  estado        EstadoSolicitud @default(PENDIENTE)
  resueltaPorId Int?
  resueltaEn    DateTime?
  comentarioAdmin String?
  creadaEn      DateTime        @default(now())
}
```
(Relaciones `@relation` completas a definir por el agente siguiendo estos campos; no agregar campos nuevos.
Sí se permiten los **campos de relación** que Prisma exige en ambos lados (ej. `Usuario.ventas Venta[]`, `LineaVenta.venta Venta @relation(...)`): son virtuales y no crean columnas. No se permite ninguna columna adicional.)

## 3. Seed (`prisma/seed.ts`)
- TipoPan: "Pan normal" (80, 15, 1000, 20) y "Pan hamburguesa" (90, 0, 0, 18).
- Usuario ADMIN `admin` con contraseña de `.env` (`ADMIN_PASSWORD_INICIAL`).
- Usuario CAJERO "Cajero 1" con PIN de `.env` (`CAJERO_PIN_INICIAL`).

## 4. Lógica compartida (`shared/src/calculo-venta.ts`)

```ts
calcularLinea(tipo: {precioCentavos, vendajePorcentaje, umbralVendajeCentavos},
              modo: 'CANTIDAD'|'BOLIVIANOS', valor: number)
  => { panesPagados, panesVendaje, panesEntregados, montoCentavos }
calcularVenta(lineas[]) => { lineas[], totalCentavos, totalPanesEntregados }
```
Reglas exactas: Constitución §4.3. Lanza `ErrorMontoInsuficiente` si `panesPagados = 0`; `ErrorValorInvalido` si el valor ≤ 0 o no es entero.

### Casos de prueba obligatorios
| # | Tipo | Modo | Valor | Pagados | Vendaje | Entregados | Cobro |
|---|---|---|---|---|---|---|---|
| 1 | Normal | CANTIDAD | 100 | 100 | 15 | 115 | 8000 |
| 2 | Normal | CANTIDAD | 10 | 10 | 0 (8 Bs < 10) | 10 | 800 |
| 3 | Normal | CANTIDAD | 13 | 13 | 1 (floor 1,95) | 14 | 1040 |
| 4 | Normal | BOLIVIANOS | 1000 | 12 | 1 (floor 1,8) | 13 | 1000 |
| 5 | Normal | BOLIVIANOS | 900 | 11 | 0 (9 Bs < 10) | 11 | 900 |
| 6 | Hamburguesa | CANTIDAD | 100 | 100 | 0 | 100 | 9000 |
| 7 | Hamburguesa | CANTIDAD | 150 | 150 | 0 | 150 | 13500 |
| 8 | Hamburguesa | BOLIVIANOS | 1000 | 11 | 0 | 11 | 1000 |
| 9 | Normal | BOLIVIANOS | 50 | — | — | — | ErrorMontoInsuficiente |
| 10 | Ambos: Normal CANT 100 + Hamb CANT 50 | | | | | 165 | 12500 |

## 5. Utilidad de fecha
`shared/src/fecha-negocio.ts`: `fechaNegocio(date)` devuelve la fecha `YYYY-MM-DD` en `America/La_Paz`.

## 6. Esquemas Zod (`/shared`)
En esta spec se crean **solo** estos dos esquemas. Los demás se crean en la spec de cada módulo.

- `shared/src/esquemas/tipo-pan.ts` → `TipoPanSchema`:
  - `nombre`: string no vacío.
  - `precioCentavos`: entero > 0.
  - `vendajePorcentaje`: entero de 0 a 100.
  - `umbralVendajeCentavos`: entero ≥ 0.
  - `panesPorLata`: entero > 0.
- `shared/src/esquemas/linea-venta.ts` → `LineaVentaSchema`:
  - `tipoPanId`: entero > 0.
  - `modo`: `'CANTIDAD' | 'BOLIVIANOS'`.
  - `valor`: entero > 0 (panes en CANTIDAD, centavos en BOLIVIANOS).

Se exportan también los tipos inferidos (`z.infer`). Mensajes de error en español.

## 7. PWA y frontend servido por el backend (versión mínima)
- Frontend: configurar `vite-plugin-pwa` con:
  - manifest: `name` y `short_name` "El Trigal", `theme_color` y `background_color` definidos, `display: standalone`, `start_url: /`.
  - Íconos simples en PNG de 192×192 y 512×512 en `frontend/public/`.
  - Service worker generado por el plugin (`registerType: 'autoUpdate'`).
- Backend: en producción (`NODE_ENV=production`) sirve los archivos estáticos de `frontend/dist`. Cualquier ruta que no empiece con `/api` devuelve `index.html`. Se usa el soporte estático de Express que ya trae NestJS (`NestExpressApplication.useStaticAssets`), sin agregar dependencias.
- En desarrollo se sigue usando `npm run dev -- --host` del frontend.

## Checklist de verificación
- [x] PostgreSQL nativo responde en localhost:5432.
- [x] `npx prisma migrate dev` crea todas las tablas sin error.
- [x] Seed crea 2 tipos de pan, 1 admin y 1 cajero.
- [x] Los 10 casos de prueba de cálculo pasan.
- [x] `GET /api/salud` responde `{ ok: true }`.
- [x] El frontend abre desde un celular en la misma red WiFi.
- [x] Los esquemas Zod de TipoPan y LineaVenta aceptan datos válidos y rechazan datos inválidos (con pruebas).
- [x] `npm test` pasa en `shared`, `backend` y `frontend`.
- [x] En producción, el backend sirve `frontend/dist` y `/api/salud` sigue respondiendo.
- [x] El sistema abre desde el celular por la red local (http://IP-LOCAL:3000) y se puede agregar a la pantalla de inicio como acceso directo.
- [x] No hay ningún `float` usado para dinero.

# CONSTITUTION.md — Sistema "El Trigal"

> Ley suprema del proyecto. Ninguna spec ni línea de código puede contradecir este documento.
> Si una orden del usuario o una spec choca con esta Constitución, el agente **se detiene y avisa** en vez de implementar.

---

## 1. Propósito

Sistema de caja, control de producción y reportes para la panadería **El Trigal** (Potosí, Bolivia).
Fase actual: uso **local** en la red WiFi del local. Debe poder migrar a la nube sin rehacer la arquitectura.

## 2. Stack tecnológico (no negociable)

| Capa | Tecnología |
|---|---|
| Lenguaje | TypeScript (estricto: `"strict": true`) en todo el proyecto |
| Backend | Node.js LTS + NestJS (API REST, prefijo `/api`) |
| Base de datos | PostgreSQL 16 |
| ORM / migraciones | Prisma |
| Frontend | React + Vite + Tailwind CSS, instalable como PWA (`vite-plugin-pwa`) |
| Estado servidor en frontend | TanStack Query |
| Validación | Zod (esquemas compartidos backend/frontend) |
| Reportes | `exceljs` (Excel) y `pdfmake` (PDF), generados en el backend |
| Autenticación | JWT + hash `argon2` para contraseñas y PINes |
| Pruebas | Vitest (lógica compartida y frontend), Jest + Supertest (backend) |
| Infraestructura | **Desarrollo:** PostgreSQL 16 nativo en Windows; el backend sirve el frontend compilado en la red local; `docker-compose.yml` se conserva como referencia. **Producción (desde SPEC-016):** plataforma en la nube con HTTPS, PostgreSQL gestionado con pooling y cron del proveedor (ver Enmienda 1, E3) |

No se agregan librerías fuera de esta tabla sin que una spec aprobada lo indique.

## 3. Arquitectura (estructura plana pactada)

```
/el-trigal
├── CONSTITUTION.md
├── CLAUDE.md
├── specs/              # SPEC-XXX.md aprobadas
├── shared/             # Tipos, esquemas Zod y LÓGICA DE CÁLCULO DE VENTA (única fuente)
├── backend/            # NestJS — un módulo por dominio (auth, catalogo, ventas, carros, clientes, turnos, anulaciones, reportes)
├── frontend/           # React PWA — vistas separadas por rol (/caja, /admin)
└── docker-compose.yml
```

- La lógica de cálculo (panes, vendaje, cobro) vive **solo** en `/shared` y la usan ambos lados: el frontend la usa para mostrar la ayuda al cajero; el backend **recalcula siempre** y es la autoridad. El backend nunca confía en montos enviados por el cliente.
- **Desarrollo:** un servidor (PC del local) atiende a computadoras y celulares por la red local (`http://IP-LOCAL:PUERTO`). **Producción (desde SPEC-016):** la aplicación corre en la nube con HTTPS y no depende de la PC del local (Enmienda 1, E2 y E3).

## 4. Reglas de negocio inmutables

### 4.1 Dinero
- Todo monto se guarda y calcula en **centavos enteros** (`Int`). `0,80 Bs = 80`. Prohibido usar `float` para dinero.
- Se muestra al usuario con formato `Bs 80,00`.

### 4.2 Tipos de pan
- Los tipos de pan son registros de una tabla (no código fijo). Datos iniciales:

| Tipo | Precio | Vendaje | Umbral mínimo para vendaje | Panes por lata (por defecto) |
|---|---|---|---|---|
| Pan normal | 80 ctv | 15 % | 1000 ctv (10 Bs) | 20 |
| Pan hamburguesa | 90 ctv | 0 % | — | 18 |

- Solo el **admin** puede modificar precio, % de vendaje, umbral y panes por lata.
- Cada venta guarda una **copia** del precio y del % de vendaje vigentes en ese momento. Cambiar precios nunca altera ventas pasadas.

### 4.3 Cálculo de venta (regla crítica)
Por cada línea de venta (un tipo de pan):

- **Modo POR CANTIDAD** (el cliente dice "dame N panes"):
  - `panes_pagados = N`
  - `monto = N × precio`
- **Modo POR BOLIVIANOS** (el cliente dice "dame X Bs"):
  - `panes_pagados = floor(X / precio)`
  - `monto = X` (se cobra lo que el cliente pidió; ej. 10 Bs de hamburguesa → 11 panes, cobra 10 Bs)
  - Si `panes_pagados = 0` → error "Monto insuficiente".
- **Vendaje**:
  - Solo si `monto ≥ umbral_vendaje` del tipo.
  - `vendaje = floor(panes_pagados × porcentaje / 100)` → **siempre redondeo hacia abajo**.
- `panes_entregados = panes_pagados + vendaje`
- Total de la venta = suma de los montos de sus líneas.

Una venta puede tener líneas de **uno o ambos** tipos de pan (opción "Ambos"). El umbral se evalúa **por línea**.

### 4.4 Stock (diario, solo registro)
- `stock_del_día(tipo) = Σ panes de carros del día − Σ panes_entregados de ventas válidas del día`.
- El stock **no bloquea** ventas: si queda en negativo, se vende igual y se marca en el reporte.
- El stock **se reinicia cada día**. El sobrante del día se ve en el reporte de cierre.
- "Día" = fecha calendario en zona horaria `America/La_Paz`.

### 4.5 Carros
- Un carro es de **un solo tipo** de pan.
- Número de carro **secuencial por día y por orden de salida** (1.º, 2.º, 3.º…), asignado por el sistema.
- Se compone de latas: `total = latas_completas × panes_por_lata + panes_última_lata`. La última lata puede venir incompleta.

### 4.6 Métodos de pago
- Por ahora: `EFECTIVO` o `QR`, registrados manualmente. No hay verificación bancaria.
- Cada venta tiene `estado_pago`. Hoy siempre es `REGISTRADO_MANUAL`. En el futuro existirá `CONFIRMADO_BANCO` (integración BNB) sin cambiar la tabla.
- Las credenciales de cualquier banco **solo** vivirán en el backend, nunca en el frontend.

### 4.7 Roles
- **ADMIN**: entra con usuario + contraseña. Configura, consulta, autoriza anulaciones, genera reportes.
- **CAJERO**: entra con un **PIN** de 4 a 6 dígitos. Cobra, registra carros, registra clientes, abre/cierra turno, solicita anulaciones.
- Las ventas **nunca se borran**. Solo el admin anula (con autorización registrada). El cajero solo puede **solicitar** la anulación, indicando un motivo.

### 4.8 Turnos de caja
- El cajero no puede vender sin un turno abierto.
- Apertura: efectivo inicial. Cierre: arqueo (efectivo contado vs. esperado) y se registra la diferencia.

## 5. Comportamiento del agente

1. **Cero código sombra**: no se implementa nada que no esté en una SPEC aprobada (nada de facturación, tickets, pagos bancarios, fidelización, etc., hasta que tengan spec).
2. **Regla de oro**: el agente nunca codifica sin una SPEC aprobada, y una SPEC nunca contradice esta Constitución.
3. Una spec a la vez. Al terminar: pruebas en verde + checklist de verificación de la spec cumplido.
4. Mensajes de error para el usuario en español claro. Nunca mostrar stack traces.
5. UI en español, pensada para celular primero (botones grandes, poco texto). En la computadora debe verse igual de bien.
6. Si algo es ambiguo, el agente pregunta antes de inventar.

## 6. Alcance (reemplazado por la Enmienda 1, E11)

- **En alcance (Fase 2):** portal de clientes, reservas, Google Auth, automatización con Make.com, cierre de día con informe de IA, caja local-first, uso en la nube, HTTPS y PWA instalable (en el despliegue).
- **Siguen fuera:** integración con el BNB y verificación de QR · impresión de tickets · facturación SIAT · fidelización por puntos · reparto · bloqueo de ventas por falta de stock.

---

# Enmienda 1 — Fase 2

> **Vigencia:** desde su aprobación por el responsable del proyecto (21/12/2026).
> **Alcance:** se agrega al final de la Constitución. Donde dice "**reemplaza**", sustituye al texto indicado (ya aplicado en §2, §3 y §6). Todo lo demás sigue vigente, en especial §4.1 a §4.8: dinero en centavos enteros, cálculo de venta, stock diario, carros, métodos de pago, roles y turnos.

## E1. Propósito (amplía §1)
- La Fase 2 lleva el sistema a un ciclo completo: **demanda** (portal de clientes y reservas) → **operación** (mostrador) → **análisis** (cierre de día con IA), con un diseño visual mejorado.
- Todo se construye y prueba **en local**. El despliegue en la nube es la **última spec** de la fase, pero todo se diseña desde ahora para funcionar en la nube sin reescribir.

## E2. Compatibilidad con la nube desde el diseño (regla nueva)
1. **Sin estado en memoria entre peticiones.** Las sesiones van en el JWT y los datos en la base.
   - Solo se permiten objetos de configuración inmutables (por ejemplo, las fuentes del PDF) y la conexión reutilizable a la base.
   - Nada de contadores, cachés, colas ni sesiones en variables globales.
2. **Sin escribir archivos en disco.** PDF, Excel y Word se generan en memoria y se envían como respuesta.
3. **Sin procesos permanentes.** Cada tarea programada (outbox, vencer reservas, etc.) es un servicio que se invoca por `POST /api/tareas/*`, protegido con el encabezado `Authorization: Bearer <TAREAS_SECRET>`.
   - En local la dispara un intervalo interno, solo si `TAREAS_LOCALES=true`.
   - En la nube la dispara el cron del proveedor.
   - Toda tarea debe poder ejecutarse varias veces o a la vez sin duplicar efectos (idempotente).
4. **Base de datos.** Prisma se configura con dos URL:
   - `DATABASE_URL`: con pooling; la usa la aplicación.
   - `DIRECT_URL`: conexión directa; la usan las migraciones.
   - En local las dos pueden ser iguales.
5. **Configuración en el entorno.** Toda configuración y todo secreto van en variables de entorno, documentados en `backend/.env.example` (sin valores reales).
   - Ningún secreto en el código ni en el frontend.

## E3. Infraestructura (reemplaza la fila "Infraestructura local" de §2 y la última viñeta de §3)
- **Desarrollo:** PostgreSQL 16 nativo en Windows. El backend sirve el frontend compilado en la red local. `docker-compose.yml` se conserva como referencia.
- **Producción (desde la SPEC-016):** plataforma en la nube con HTTPS, PostgreSQL gestionado con pooling y cron del proveedor. La plataforma exacta se define y justifica en la SPEC-016.

## E4. Roles y autenticación (amplía §4.7)
- **CLIENTE (rol nuevo):** entra con Google OAuth 2.0. Solo ve y opera lo suyo: su perfil y sus reservas.
- **ADMIN:** entra con Google si su correo está en `ADMIN_EMAILS`. Su usuario y contraseña actuales siguen funcionando como respaldo.
- **CAJERO:** sigue entrando con PIN.
- El rol lo decide **siempre el backend**, nunca el frontend ni los datos que entrega Google.

## E5. Cálculo determinista y uso de IA (regla nueva)
1. Todas las cifras (montos, panes, stock, comparaciones y porcentajes) las calcula el **backend de forma determinista** y quedan guardadas.
2. La IA recibe esas cifras ya calculadas. Solo puede analizarlas (tendencias, comparaciones, anomalías) y sugerir decisiones operativas, y cada sugerencia debe justificarse con datos del payload.
3. **La IA nunca genera cifras que no estén en el payload.** El backend verifica las cifras que la IA cita. Si alguna no coincide, el análisis se marca **"Requiere revisión"**.
4. Todo texto generado por IA se muestra con la etiqueta **"Generado por IA"**.

## E6. Privacidad (regla nueva)
1. A Make.com y a cualquier IA solo se envían **IDs, alias y métricas agregadas**, armados con una **lista explícita de campos permitidos**. Nunca se envían registros completos.
2. **Clientes:**
   - Nunca se envía su **nombre real**, **CI/NIT**, **celular**, **dirección** ni **correo**, ni a Make.com ni a la IA.
   - Se identifican con un alias estable, **"Cliente #ID"**: el mismo cliente tiene siempre el mismo alias, para que se pueda detectar recurrencia.
   - El nombre real solo se ve dentro del sistema (`/admin`).
3. **Cajeros:**
   - El **nombre real sí puede ir a Make.com**, para la planilla y el correo del responsable.
   - Al **prompt de la IA** solo va el alias estable **"Cajero #ID"**.

## E7. Resiliencia (regla nueva)
1. Todo envío a un servicio externo pasa por una **tabla outbox** con reintentos. El registro del envío se guarda en la misma transacción que el hecho que lo genera.
2. Una falla externa **nunca bloquea ni revierte** una venta, un turno o un cierre.

## E8. Caja local-first (regla nueva; se implementa antes del despliegue)
1. Cobrar y registrar carros debe funcionar **sin conexión** y sincronizar después **sin duplicar**. El servidor es idempotente por un UUID generado en el dispositivo.
2. El cálculo offline usa `/shared`. El servidor sigue siendo la autoridad, y cualquier diferencia queda registrada, nunca se descarta en silencio.

## E9. Reservas y stock (aclara §4.4)
1. Las **reservas** se limitan por la **disponibilidad aproximada**. Crear y confirmar se validan en una transacción con bloqueo, para no aceptar más reservas que el pan disponible.
2. Crear o confirmar una reserva **no afecta la caja ni los turnos**.
3. La **venta de mostrador nunca se bloquea** por stock ni por reservas (§4.4 no cambia).
4. Si una venta deja lo disponible por debajo de lo reservado, el mostrador muestra un aviso, sin bloquear: **"Faltan N panes [tipo] para cubrir las reservas confirmadas de hoy"**.

## E10. Diseño (regla nueva)
1. Existe un design system documentado (SPEC-008). **Toda pantalla nueva debe usarlo.**
2. Un rediseño **no cambia lógica de negocio ni endpoints**, y las pruebas existentes deben seguir pasando.
3. Las animaciones son sutiles, con un propósito, y respetan `prefers-reduced-motion`.

## E11. Alcance (reemplaza §6)
- **En alcance (Fase 2):** portal de clientes, reservas, Google Auth, automatización con Make.com, cierre de día con informe de IA, caja local-first, uso en la nube, HTTPS y PWA instalable (en el despliegue).
- **Siguen fuera:** integración BNB y verificación de QR, impresión de tickets, facturación SIAT, fidelización por puntos, reparto y bloqueo de ventas por stock.

## E12. Modelo de datos y dependencias (amplía §2 y §5)
1. El modelo de datos se puede ampliar en la Fase 2. **Queda sin efecto la regla "no agregar campos" de la SPEC-001**, con estas condiciones:
   - Cada spec declara **explícitamente** las columnas y tablas que agrega.
   - Todo cambio va por **migración de Prisma versionada**.
   - **Prohibido borrar o renombrar** columnas existentes con datos: solo se agregan. Las columnas nuevas deben ser **opcionales o tener un valor por defecto**.
   - Ninguna migración borra ni reescribe ventas existentes.
2. **Dependencias:** toda dependencia nueva se justifica y se aprueba en su spec.

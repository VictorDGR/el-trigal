# SPEC-011 — Reservas y stock aproximado

**Estado:** APROBADA (por el responsable, 22/12/2026, con las decisiones P1–P7 aceptadas tal como están)
**Depende de:** SPEC-004 (cálculo de venta), SPEC-005 (carros y stock), SPEC-009 (clientes vinculados), SPEC-010 (portada, horario y disponible público)
**Constitución:** §4.1 (centavos), §4.3 (cálculo en `/shared`), §4.4 (la venta nunca se bloquea); Enmienda 1: E2 (tareas por `/api/tareas/*`), E6, E9 (reservas y stock), E10, E12

---

## Decisiones del responsable (22/12/2026: las 7 aceptadas)

| # | Pregunta | Recomiendo |
|---|---|---|
| P1 | ¿Para qué días se puede reservar? ("anticipación") | **Hoy y mañana.** Configurable: `diasMaximos` de 0 (solo hoy) a 3. Además hay una **anticipación mínima** de 30 minutos: no se puede reservar para dentro de 10 minutos. |
| P2 | Para mañana todavía no hay carros, así que el disponible es 0. ¿Cómo se limita? | Para **hoy**, se valida contra el disponible real (carros − ventas − reservas activas). Para **días futuros**, contra un **cupo diario de reservas** configurable por tipo (por defecto 300 panes normales y 150 de hamburguesa por día). La cajera igual confirma el mismo día, cuando ve el pan. |
| P3 | La cantidad que pide el cliente, ¿incluye la yapa? | **No.** El cliente pide panes **pagados**, como en la caja "Por cantidad". El sistema muestra cuántos recibiría con la yapa (calculada con `/shared`), y **esos panes entregados** son los que se descuentan del disponible. |
| P4 | ¿Puede el cliente cancelar? | **Sí:** una PENDIENTE en cualquier momento; una CONFIRMADA hasta 30 minutos antes de la hora de retiro (configurable). Después, solo la cajera. |
| P5 | ¿Cuántas reservas puede tener activas un cliente? | **2 activas por día de retiro.** Configurable. Evita que alguien acapare el pan. |
| P6 | ¿Cuándo vence una reserva? | A la **hora de retiro + 30 minutos de tolerancia** (configurable). Una PENDIENTE que nadie confirmó también vence a esa hora. |
| P7 | ¿En qué horario se puede retirar? | Dentro del **horario de atención** de ese día (el de "Página del negocio", SPEC-010). No hay un horario aparte para reservas. |

---

## 1. Objetivo
- Un cliente **vinculado** (SPEC-009, P3) pide pan desde el portal para hoy o mañana: tipo, cantidad, hora de retiro y una nota opcional.
- La reserva queda **PENDIENTE** hasta que la cajera revisa que el pan existe de verdad y la **confirma** (SPEC-012), para que el cliente **no venga en vano**. El portal muestra con claridad en qué estado está.
- Las reservas activas se **descuentan del disponible** que ve el público, sin permitir sobreventa: crear y confirmar validan la disponibilidad con bloqueo.
- Crear, confirmar o cancelar una reserva **no toca la caja ni los turnos**.
- Una tarea programada **vence** las reservas no retiradas.
- El admin configura los límites.

## 2. Dependencias
- **Specs:** SPEC-004 (`calcularLinea`), SPEC-005 (`stock()`), SPEC-009 (`PerfilCliente.clienteId`), SPEC-010 (`ConfiguracionNegocio.horario`, `GET /api/publico/pan`, portada "Mis reservas").
- **Reparto con SPEC-012:**
  - **SPEC-011** define el modelo, los estados, la disponibilidad, la parte del cliente, la configuración y la tarea de vencimiento. También las reglas de **confirmar y rechazar** en el servicio, con sus pruebas.
  - **SPEC-012** pone esas acciones en la pantalla de caja, hace "Entregar" con el cobro prellenado (`Venta.reservaId`) y muestra el aviso de E9 ("Faltan N panes…").
- **Variables de entorno nuevas** (en `backend/.env.example`, sin valores reales):

| Variable | Ejemplo | Para qué |
|---|---|---|
| `TAREAS_SECRET` | una cadena larga al azar | Protege `POST /api/tareas/*` con `Authorization: Bearer <TAREAS_SECRET>` (E2.3). Si falta, esas rutas responden 503. |
| `TAREAS_LOCALES` | `true` | En local, un intervalo interno llama a las tareas cada minuto. En la nube queda vacía y las llama el cron del proveedor (SPEC-016). |

## 3. Estados

```
PENDIENTE ──confirmar (cajera)──▶ CONFIRMADA ──cobrar (SPEC-012)──▶ ENTREGADA
    │ rechazar (cajera, con motivo) ─▶ RECHAZADA
    │ cancelar (cliente o cajera) ───▶ CANCELADA      (también desde CONFIRMADA, P4)
    └ vence la hora límite (tarea) ──▶ VENCIDA        (también desde CONFIRMADA)
```

- **Activas** (descuentan del disponible): `PENDIENTE` y `CONFIRMADA`.
- **Finales:** `ENTREGADA`, `CANCELADA`, `RECHAZADA` y `VENCIDA`. Una reserva en estado final no cambia nunca más.
- Cada cambio guarda quién lo hizo y cuándo. Los motivos son obligatorios al rechazar, y al cancelar si cancela la cajera.

## 4. Modelo de datos
Una migración versionada (`spec011_reservas`). Solo agrega; no toca ventas ni nada existente (E12).

**Enum nuevo `EstadoReserva`:** `PENDIENTE`, `CONFIRMADA`, `ENTREGADA`, `CANCELADA`, `RECHAZADA` y `VENCIDA`.

**Tabla `Reserva`**

| Columna | Tipo | Notas |
|---|---|---|
| `id` | `Int @id @default(autoincrement())` | |
| `clienteId` | `Int` → `Cliente` | El cliente vinculado. |
| `usuarioId` | `Int` → `Usuario` | La cuenta del portal que reservó. |
| `fechaRetiro` | `DateTime @db.Date` | Día de negocio (La Paz), como `Venta.fechaNegocio`. |
| `retiroEn` | `DateTime` | Hora de retiro elegida (instante). |
| `limiteEn` | `DateTime` | `retiroEn + tolerancia` (P6). |
| `estado` | `EstadoReserva @default(PENDIENTE)` | |
| `montoEstimadoCentavos` | `Int` | Calculado con `/shared` al crear; es solo informativo. El precio final es el vigente al cobrar. |
| `nota` | `String?` | Hasta 120 caracteres, p. ej. "Paso con mi hijo". |
| `creadaEn` | `DateTime @default(now())` | |
| `confirmadaEn` / `confirmadaPorId` | `DateTime?` / `Int?` → `Usuario` | |
| `cerradaEn` / `cerradaPorId` | `DateTime?` / `Int?` → `Usuario` | Al pasar a un estado final. `null` en la persona si fue la tarea (VENCIDA). |
| `motivo` | `String?` | Motivo de rechazo o de cancelación (5–200 caracteres). |

Índices: `@@index([fechaRetiro, estado])`, `@@index([clienteId, fechaRetiro])` y `@@index([estado, limiteEn])` (para la tarea).

**Tabla `LineaReserva`**

| Columna | Tipo | Notas |
|---|---|---|
| `id` | `Int @id @default(autoincrement())` | |
| `reservaId` | `Int` → `Reserva` | |
| `tipoPanId` | `Int` → `TipoPan` | Una línea por tipo: "Ambos" son dos líneas. |
| `cantidad` | `Int` | Panes **pagados** que pide el cliente (P3). |
| `panesEntregados` | `Int` | Cantidad + yapa, calculado con `calcularLinea(tipo, 'CANTIDAD', cantidad)`. Es lo que descuenta del disponible. |
| `precioCentavosSnapshot` | `Int` | El precio con que se estimó. |
| `montoEstimadoCentavos` | `Int` | |

`@@unique([reservaId, tipoPanId])`

**`ConfiguracionNegocio`: columnas nuevas, todas con valor por defecto (E12)**

| Columna | Tipo | Por defecto | Uso |
|---|---|---|---|
| `reservasActivas` | `Boolean` | `true` | Interruptor general: apagado, el portal muestra "Las reservas están pausadas por hoy". |
| `reservaMaxPanes` | `Int` | `200` | Máximo de panes pagados por reserva, sumando todos los tipos. |
| `reservaAnticipacionMin` | `Int` | `30` | Minutos mínimos entre "ahora" y la hora de retiro (P1). |
| `reservaDiasMaximos` | `Int` | `1` | 0 = solo hoy; 1 = hoy y mañana; como máximo 3 (P1). |
| `reservaToleranciaMin` | `Int` | `30` | Minutos después de la hora de retiro antes de vencer (P6). |
| `reservaCancelarHastaMin` | `Int` | `30` | El cliente cancela una CONFIRMADA hasta N minutos antes (P4). |
| `reservaMaxActivasPorDia` | `Int` | `2` | Por cliente y por día de retiro (P5). |
| `reservaCupoFuturo` | `Json` | `{ "<tipoPanId>": cupo }` | Cupo diario por tipo para días futuros (P2). Por defecto, normal 300 y hamburguesa 150. Un tipo sin cupo no se puede reservar a futuro. |

**Bloqueo nuevo:** `pg_advisory_xact_lock(7, yyyymmdd de fechaRetiro)`. Los espacios 3, 4, 5 y 6 ya están en uso. Crear, confirmar y la tarea toman el bloqueo del día, así que dos reservas simultáneas no pueden pasar ambas por el último pan.

## 5. Disponibilidad (cálculo determinista, en el backend)
Se agrega a `/shared/src/reservas.ts` como **funciones puras** (backend y portal usan la misma cuenta, igual que el cálculo de venta):

```
activas(tipo, día)       = Σ panesEntregados de líneas de reservas PENDIENTE o CONFIRMADA de ese día y tipo
disponibleHoy(tipo)      = carros de hoy − panes entregados en ventas VÁLIDAS de hoy − activas(tipo, hoy)
disponibleFuturo(tipo,d) = cupo(tipo) − activas(tipo, d)
público                  = redondeo hacia abajo a decenas (SPEC-010 §4); ≤ 0 → "Consultar en mostrador"
```

- **Crear:** para cada línea, `panesEntregados ≤ disponible` (hoy) o `≤ disponibleFuturo` (día futuro). Si no alcanza: 409 "No hay suficiente pan normal para tu reserva. Prueba con menos o consulta en mostrador."
- **Confirmar:** se vuelve a validar contra el disponible **sin contar esta misma reserva** (ya estaba dentro de las activas), con el stock real del momento. Si no alcanza: 409 "No alcanza el pan para confirmar: faltan N panes [tipo]". La cajera puede rechazarla con motivo.
- **Venta de mostrador:** **nunca** se bloquea (§4.4, E9.3). Si deja el disponible por debajo de lo reservado y confirmado, SPEC-012 muestra el aviso de E9.
- **Endpoint público** (`GET /api/publico/pan`, SPEC-010): ahora descuenta las reservas activas de hoy. Sigue devolviendo solo el número redondeado; nunca cuántas reservas hay ni de quién.

## 6. Monto estimado
- Por línea, `calcularLinea(tipoActual, 'CANTIDAD', cantidad)` de `/shared`. El total es la suma.
- Se guarda como **estimado** y se muestra como "≈ Bs 92,00 · El precio final es el del momento de cobrar".
- No se cobra nada al reservar: no hay pago adelantado (el pago real es en el mostrador, SPEC-012).

## 7. Endpoints

**Cliente (`@Roles('CLIENTE')`; exige una cuenta vinculada, si no 403 "Tu cuenta aún no está vinculada a tu ficha de cliente")**

| Método | Ruta | Cuerpo | Respuesta | Errores (en español) |
|---|---|---|---|---|
| GET | `/api/portal/reservas/opciones` | — | `{ activas: bool, dias: [{ fecha, etiqueta: "Hoy" \| "Mañana" \| "Jueves 24", abre, cierra, horaMinima }], tipos: [{ id, nombre, precioCentavos, vendaje…, disponibleAprox }], maxPanes }` | — |
| POST | `/api/portal/reservas/estimar` | `{ fecha, lineas: [{ tipoPanId, cantidad }] }` | `{ lineas: [{ …, panesEntregados, montoEstimadoCentavos }], totalEstimadoCentavos }` (sin guardar) | 400 de validación |
| POST | `/api/portal/reservas` | `{ fecha, hora: "HH:MM", lineas: [{ tipoPanId, cantidad }], nota? }` | La reserva creada (PENDIENTE) | 400 "Elige al menos un tipo de pan" · 400 "La cantidad debe ser un número entero mayor que cero" · 400 "Puedes reservar hasta 200 panes por reserva" · 400 "Solo puedes reservar para hoy o mañana" · 400 "Elige una hora dentro del horario de atención (06:00–20:00)" · 400 "Reserva con al menos 30 minutos de anticipación" · 409 "Ese día estamos cerrados" · 409 "Ya tienes 2 reservas para ese día" · 409 "No hay suficiente pan normal para tu reserva…" · 409 "Las reservas están pausadas por hoy" · 400 "Tipo de pan no disponible" |
| GET | `/api/portal/reservas` | `?estado=activas\|historial` | Mis reservas: estado, líneas, panes, estimado, hora, motivo | — |
| POST | `/api/portal/reservas/:id/cancelar` | — | La reserva (CANCELADA) | 404 "Reserva no encontrada" (también si es de otro cliente) · 409 "Esta reserva ya no se puede cancelar" · 409 "Ya no puedes cancelar: faltan menos de 30 minutos. Llámanos o escríbenos por WhatsApp." |

**Admin (`@Roles('ADMIN')`)**

| Método | Ruta | Cuerpo | Respuesta | Errores |
|---|---|---|---|---|
| GET | `/api/reservas/configuracion` | — | La configuración de reservas | — |
| PUT | `/api/reservas/configuracion` | Los 8 campos de §4 | La configuración guardada | 400, p. ej. "El máximo de panes debe estar entre 1 y 2000" · "Los días máximos deben estar entre 0 y 3" · "El cupo debe ser un número entero de 0 a 5000" |
| GET | `/api/reservas` | `?fecha&estado` | Reservas con su cliente (nombre real: está dentro del sistema, E6) | — |

**Tareas (`@Publico()` + secreto; E2.3)**

| Método | Ruta | Encabezado | Respuesta | Errores |
|---|---|---|---|---|
| POST | `/api/tareas/vencer-reservas` | `Authorization: Bearer <TAREAS_SECRET>` | `{ vencidas: N }` | 401 "Tarea no autorizada" · 503 "Tareas no configuradas" |

- La tarea marca VENCIDA toda reserva activa con `limiteEn < ahora`, en lotes, tomando el bloqueo del día.
- Es **idempotente**: correrla dos veces o a la vez no cambia el resultado (`WHERE estado IN (activas) AND limiteEn < ahora`).
- Con `TAREAS_LOCALES=true`, un `setInterval` de 60 s dentro del backend la llama (solo en local, E2.3). El módulo `tareas` queda listo para el outbox de SPEC-013.

**Servicio para SPEC-012** (con sus reglas y pruebas aquí; las rutas y la pantalla van en SPEC-012):
- `confirmar(reservaId, cajeroId)`: solo desde PENDIENTE; revalida el disponible (§5).
- `rechazar(reservaId, cajeroId, motivo)`: solo desde PENDIENTE.
- `cancelarPorCaja(reservaId, cajeroId, motivo)`: desde PENDIENTE o CONFIRMADA.

## 8. Pantallas (design system SPEC-008, celular primero)

**Portal del cliente**
1. **"Reservar pan"** (hero y "Nueva reserva"), con un cliente vinculado, abre **`/portal/reservar`**, un formulario de 3 pasos en una sola pantalla:
   1. **¿Qué pan?** `SelectorTarjetas` con los tipos (se pueden elegir los dos) y, por cada tipo, un campo de cantidad con botones − / + de 48 px y el `TecladoNumerico` en el celular. Debajo, en vivo: "Recibirás 115 panes (100 + 15 de yapa) · ≈ Bs 80,00" y "~120 u. disponibles hoy".
   2. **¿Cuándo?** `SelectorSegmentado` Hoy / Mañana y las horas de retiro como chips cada 30 minutos dentro del horario, desde la hora mínima. Las horas que ya no sirven no aparecen.
   3. **Nota** (opcional) y el resumen. Botón `xl` **"Enviar reserva"**.
   - Al enviar, se confirma en el mismo lugar (`IconoCheck` animado + "¡Reserva enviada!") con el texto clave: **"La cajera revisará que tu pan esté listo y la confirmará. Te avisamos aquí."**
2. **Mis reservas** (sección de la portada y `/portal/cuenta`): tarjetas con un `Badge` de estado **muy visible**:
   - **Pendiente** ("Esperando confirmación", aviso, con un punto que late suave);
   - **Confirmada** ("¡Lista! Pasa a recogerla a las 07:30", éxito);
   - **Rechazada**, con el motivo;
   - **Vencida** y **Cancelada**, apagadas.
   - La lista se refresca cada 30 s mientras está visible. Cuando pasa de Pendiente a Confirmada, la tarjeta hace un `pop` y aparece "¡Confirmada!" en el mismo lugar.
   - Botón "Cancelar reserva" con `ModalConfirmar`, mientras la regla de P4 lo permita.
3. **Cuenta pendiente de vínculo:** en lugar del formulario, `EstadoVacio` "Tu cuenta está en revisión. Podrás reservar cuando el administrador la apruebe."
4. **Reservas pausadas o sin pan:** mensajes claros, sin formulario.

**Admin → "Reservas"** (página nueva del menú)
- **Configuración** (los 8 campos, con ayudas y "Guardado ✓").
- **Lista del día** (fecha, estado, cliente, panes y hora), solo de consulta. Las acciones de mostrador son de SPEC-012.

**Criterios:** como SPEC-008: sin desplazamiento horizontal en 360 px, controles de al menos 48 px y `prefers-reduced-motion` (el punto que late y el `pop` no se animan).

## 9. Dependencias nuevas propuestas
**Ninguna.** El intervalo local es `setInterval` de Node, y el cálculo y la validación usan lo que ya existe (`/shared` y Zod).

## 10. Límites y costos de servicios externos
- **No usa servicios externos.**
- **No se notifica al cliente por correo ni WhatsApp:** su correo no puede ir a Make.com (E6), y un SMS o WhatsApp automático tendría costo. El cliente ve el estado en el portal, que se refresca cada 30 s. Si más adelante se quiere avisar, sería otra spec.
- La tarea se llamará desde el cron del proveedor en SPEC-016. Algunos planes gratuitos solo permiten **1 cron al día**: se revisará allí. Mientras tanto, la vista del portal trata como vencida toda reserva con `limiteEn` pasado, aunque la tarea no haya corrido.

## 11. Fuera de alcance
- Confirmar, rechazar, entregar y cobrar desde la caja, y el aviso de E9: SPEC-012.
- Pago adelantado, señas o QR al reservar.
- Notificaciones push, correo o WhatsApp al cliente.
- Reservas recurrentes ("todos los días 100 panes").
- Eventos a Make.com: SPEC-013.

## 12. Pruebas automáticas
- **Shared:** disponibilidad (hoy, futuro, redondeo, sin contar la propia reserva al confirmar), panes entregados con yapa por `/shared`, validación de hora, día y anticipación con la hora de La Paz.
- **Backend:**
  - crear con cada error de §7;
  - cliente no vinculado → 403;
  - **concurrencia:** dos reservas por el último pan → la segunda recibe 409 (bloqueo pedido y revalidado);
  - cancelar (regla de 30 min, reserva de otro cliente → 404);
  - confirmar y rechazar (solo desde PENDIENTE, revalida el stock);
  - la tarea: secreto, idempotencia y que solo vence las pasadas;
  - `GET /api/publico/pan` descuenta las reservas activas de hoy y no expone conteos;
  - crear, confirmar o cancelar no crea ventas ni toca turnos.
- **Frontend:** horas de retiro disponibles y texto de entrega y estimado.
- Las pruebas que ya existen siguen pasando.

## Checklist de verificación
- [x] Migración `spec011_reservas` aplicada (`Reserva`, `LineaReserva`, `EstadoReserva` y columnas nuevas con valores por defecto en `ConfiguracionNegocio`) sin tocar datos existentes.
- [ ] Un cliente vinculado reserva para hoy o mañana desde el celular; uno sin vincular ve "Tu cuenta está en revisión…".
- [ ] El formulario muestra en vivo los panes con yapa y el estimado calculado con `/shared`; el precio final se aclara.
- [ ] La reserva nace PENDIENTE y el portal dice claramente "Esperando confirmación"; al confirmarse (SPEC-012) cambia sola a "¡Lista!" sin recargar.
- [x] El disponible público baja con las reservas activas de hoy, redondeado a decenas; nunca muestra conteos de reservas.
- [x] No se puede reservar más de lo disponible (hoy) ni del cupo (futuro), tampoco con dos pedidos al mismo tiempo.
- [x] Se respetan el máximo de panes, el horario de atención, la anticipación, los días máximos y el máximo de activas por día.
- [x] El cliente cancela según P4; una reserva de otro cliente no se puede ver ni cancelar.
- [x] La tarea vence las reservas pasadas de su hora límite; exige `TAREAS_SECRET`; con `TAREAS_LOCALES=true` corre sola cada minuto en local.
- [x] Crear, confirmar o cancelar reservas no crea ventas ni toca turnos ni caja.
- [ ] El admin configura los límites en "Reservas".
- [ ] Pantallas con el design system: sin desplazamiento horizontal en 360 px, controles de al menos 48 px y `prefers-reduced-motion`.
- [x] `npm test` pasa en los tres paquetes.


_22/12/2026: implementada. Pruebas: shared 197, backend 217 (18 nuevas de reservas), frontend 57. Los puntos sin marcar son de pantalla y los revisa el responsable (proceso visual de CLAUDE.md). La confirmación desde la caja llega con SPEC-012; mientras tanto, las reglas de confirmar y rechazar están probadas en el servicio._

---

## Anexo: requisitos originales del responsable

> ## Requisitos del responsable
> - Estados: `PENDIENTE → CONFIRMADA → ENTREGADA`, o `CANCELADA` / `RECHAZADA` / `VENCIDA`.
> - Líneas con tipo de pan y cantidad. El monto estimado se calcula con `/shared/src/calculo-venta.ts`. El precio final es el vigente al cobrar.
> - Disponible para el portal = carros del día − panes entregados en ventas válidas − reservas PENDIENTES/CONFIRMADAS no entregadas, **redondeado hacia abajo a decenas**: "~120 u. · Aproximado, sujeto a confirmación en mostrador". Si es ≤ 0: "Consultar en mostrador".
> - Crear o confirmar una reserva **no** toca la caja ni los turnos.
> - Concurrencia: crear y confirmar validan la disponibilidad dentro de una transacción con bloqueo (sin sobreventa).
> - Hora límite de retiro; la tarea programada vence las reservas no retiradas (`/api/tareas/*` con `TAREAS_SECRET`; en local se dispara con `TAREAS_LOCALES=true`).
> - Límites configurables por el admin: máximo de panes, horario y anticipación.
> 
> ## Aclaraciones del responsable (22/12/2026, al responder SPEC-009)
> - La reserva es una **solicitud que espera respuesta**: la cajera revisa que el pan pedido exista de verdad y la confirma, para que el cliente **no venga en vano**. El portal debe mostrar con claridad cuándo la reserva está pendiente y cuándo ya está confirmada.
> - Solo pueden reservar los clientes con la cuenta **vinculada** a un `Cliente` (SPEC-009, P3).

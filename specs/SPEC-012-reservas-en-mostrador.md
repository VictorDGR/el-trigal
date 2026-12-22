# SPEC-012 — Reservas en el mostrador

**Estado:** APROBADA (por el responsable, 22/12/2026)
**Constitución:** Enmienda 1 — E2, E7, E9, E10, E12
**Depende de:** SPEC-003 (turnos), SPEC-004 (cobro), SPEC-006 (anulaciones), SPEC-008 (design system), SPEC-011 (reservas)

## Decisiones del responsable (22/12/2026)
- **R1 a R11 aceptadas** con la opción recomendada, incluidas **R2** (el vínculo vigente vive en la reserva; la venta nunca se modifica) y **R4** ("Listo a las HH:MM" no revisa el stock actual).
- **Agregado a R10:** la consulta cada 15 s se **pausa con la pestaña oculta** (Page Visibility API). Al volver a estar visible consulta de inmediato y reanuda el intervalo; si hay reservas nuevas, suena y muestra el aviso normal.
- Se implementa con el proceso visual de CLAUDE.md: sin capturas; al terminar se indica cómo verlo y se espera el "aprobado".

## 0. Revisión contra lo implementado (Claude, 22/12/2026), para decidir antes de aprobar
La spec la escribió el responsable. Al compararla con SPEC-011 (ya implementada) y con la Constitución encontré estos puntos. Cada uno trae la opción que recomiendo.

| # | Punto | Qué choca o falta | Recomiendo |
|---|---|---|---|
| R1 | Campos de §8 que ya existen | SPEC-011 ya creó `confirmadaEn`, `confirmadaPorId`, `cerradaEn`, `cerradaPorId` y `motivo` en `Reserva`. | **No duplicar.** "Atendida por/en" = `confirmadaPorId/En` (al confirmar) o `cerradaPorId/En` (al rechazar, no vino o entregar). `motivoRechazo` = `motivo`. Solo se agregan `listoA`, `notaCajera` y `confirmadaConCambios`. |
| R2 | Anular la venta de una reserva (§7) | "Quitar el vínculo con la venta" sería **editar una venta**, y la Constitución §4.7 dice que las ventas nunca se borran. Además, con `Venta.reservaId @unique`, la reserva no se podría volver a entregar con otra venta. | `Venta.reservaId` **sin `@unique`** y **nunca se modifica** (es historial). El vínculo "vigente" vive en `Reserva.ventaId @unique` (la reserva sí se puede editar). Al anular: `Reserva.ventaId = null` y la reserva vuelve a CONFIRMADA o queda CANCELADA, como dice §7. La venta anulada conserva su `reservaId`. |
| R3 | "Confirmar con cambios" (§6.1) | Para que el cliente vea "80 de 100", hay que guardar lo que pidió al principio. | Columna nueva `LineaReserva.cantidadPedida Int?`: guarda la cantidad original solo cuando se reduce. `cantidad` y `panesEntregados` pasan a ser los confirmados y se recalcula la yapa con `/shared`. |
| R4 | "Listo a las HH:MM" (siguiente tanda) | SPEC-011 exige que el pan **ya** alcance para confirmar, pero en la siguiente tanda ese pan todavía no está. | Con **"Listo ahora"** se valida el disponible actual (como hoy). Con **"Listo a las HH:MM"** no se valida el stock actual: la cajera se compromete a que sale en ese carro. Igual cuenta como reserva activa y, si falta pan, el aviso de E9 lo recuerda. |
| R5 | Reservas de **mañana** | En SPEC-011 (P2) se acordó: "la cajera confirma el mismo día". | Pestaña extra **"Mañana (N)"**, solo de consulta. La notificación y los botones de confirmar solo aplican a las reservas **de hoy**. Las de mañana avisan cuando llega ese día. |
| R6 | El cliente llega **tarde** | Una CONFIRMADA con el límite vencido se ve VENCIDA (SPEC-011) y "Entregar" pide CONFIRMADA. | Permitir **"Entregar"** a una CONFIRMADA del mismo día aunque haya pasado el límite, **mientras la tarea no la haya marcado VENCIDA**. Si ya está vencida, se le vende normal sin reserva. |
| R7 | Recordatorio de 5 min (§4) | Va en `ConfiguracionNegocio`. | Columna `reservaRecordatorioMin Int @default(5)`, editable en Admin → Reservas → Límites. |
| R8 | `HistorialReserva` (§8) | SPEC-011 ya cambia estados (crear, cancelar, vencer) sin historial. | Desde esta spec, **todo** cambio de estado se registra, también los de SPEC-011 (cliente crea o cancela, la tarea vence). La tarea registra con `usuarioId = null`. |
| R9 | Sonido | Los navegadores solo reproducen sonido después de que la persona tocó la pantalla al menos una vez. | Sonido generado con **Web Audio** (sin archivos de audio ni librerías). Al abrir la caja, si el navegador todavía no permite sonido, aparece "Toca para activar el sonido de reservas". |
| R10 | Secciones obligatorias que faltan | Faltan "Dependencias nuevas" y "Límites y costos". | **Dependencias nuevas: ninguna.** **Costos:** consultar cada 15 s son unas 4 peticiones por minuto por caja abierta; en la nube (SPEC-016) eso entra holgado en los planes gratuitos, pero se revisa allí. Sin servicios externos. |
| R11 | Quién confirma (§3) | Confirmar no toca la caja. | **Confirmar, rechazar y "No vino":** CAJERO (con o sin turno abierto) y ADMIN. **"Entregar":** solo CAJERO con turno abierto, porque es una venta (SPEC-004). |

## 1. Objetivo
Que la cajera vea y atienda las reservas de los clientes lo antes posible, confirme solo lo que de verdad puede entregar (para que el cliente no venga en vano) y las cobre con el mismo flujo rápido de la caja.

## 2. Aclaraciones del responsable
- La reserva es una **solicitud que espera respuesta**: la cajera revisa que el pan exista de verdad y la confirma. El portal muestra con claridad si está pendiente o confirmada.
- Solo reservan clientes con la cuenta **vinculada** a un `Cliente` (SPEC-009, P3).
- La cajera **recibe una notificación** para atender la reserva lo antes posible.

## 3. Quién lo usa
- CAJERO con turno abierto y ADMIN.
- Requiere conexión a internet (no funciona en modo offline de SPEC-015).

## 4. Notificaciones a la cajera
Mientras la cajera tenga cualquier pantalla de `/caja` abierta:
- **Consulta periódica** cada 15 segundos (compatible con la nube, E2: sin conexiones permanentes) a un endpoint liviano que devuelve el número de pendientes y la última reserva.
- Cuando llega una reserva nueva:
  - **Sonido** corto (activable/desactivable desde la caja; se guarda la preferencia en el dispositivo).
  - **Vibración** en celulares que lo permitan.
  - **Aviso emergente** (toast) que no tapa el botón Cobrar: "Nueva reserva · Doña Rosa · 100 normales · para las 10:30", con el botón "Ver".
  - **Contador** en el menú de la caja: "Reservas (3)", en dorado si hay pendientes.
  - **Título de la pestaña**: "(3) El Trigal", para verlo aunque esté en otra pestaña.
- **Recordatorio:** si una reserva sigue PENDIENTE más de 5 minutos (configurable por el admin), el sonido se repite una vez por minuto y la tarjeta se marca "Esperando respuesta hace N min".
- **Si hay una venta en curso,** el aviso no interrumpe: solo suena y actualiza el contador. El toast aparece al terminar la venta.
- Fuera de alcance por ahora: notificaciones del sistema operativo con la pantalla apagada (requieren HTTPS; se evalúan en SPEC-016).

## 5. Pantalla "Reservas" en la caja (`/caja/reservas`)
- Pestañas: **Pendientes** (con contador) · **Confirmadas de hoy** · **Historial del día** (entregadas, rechazadas, canceladas, vencidas).
- Cada tarjeta muestra: nombre del cliente, celular (botón para llamar o abrir WhatsApp), líneas (tipo y cantidad), panes a entregar con vendaje y monto estimado (cálculo de `/shared` con el precio vigente), hora límite de retiro, nota del cliente si la hay y antigüedad de la solicitud.
- Arriba de la lista, el **disponible por tipo** (de SPEC-011) para decidir rápido.
- Orden: pendientes primero, de la más antigua a la más nueva; confirmadas por hora de retiro.
- En celular, una columna; en PC, la lista a la izquierda y el detalle a la derecha.

## 6. Acciones

### 6.1 Confirmar
- La cajera elige cuándo estará listo:
  - **"Listo ahora"**: hay pan suficiente en este momento.
  - **"Listo a las HH:MM"** (siguiente tanda): el pan sale en el próximo carro. Atajos: +15 min, +30 min, +1 h, u hora manual. No puede ser posterior a la hora límite de retiro.
- **Confirmar con cambios:** si no alcanza, puede bajar la cantidad de alguna línea (nunca subirla) y escribir una nota opcional. El cliente ve "Confirmada con cambios: 80 de 100 panes normales" y puede cancelar si no le sirve.
- La validación de disponibilidad se hace en una transacción con bloqueo (E9). Si al confirmar ya no alcanza, se muestra el disponible actual y se sugiere "Confirmar con cambios" o "Listo a las HH:MM".

### 6.2 Rechazar
- Motivo obligatorio con opciones rápidas: "No hay pan suficiente", "Fuera de horario", "No podemos para esa hora", "Otro" (texto libre).
- El cliente ve el motivo en el portal.

### 6.3 Entregar y cobrar
- Desde una reserva CONFIRMADA, **"Entregar"** abre la pantalla de cobro (`/caja/vender`) prellenada con: cliente, tipos y cantidades de la reserva, y el indicador "Reserva #N".
- Precio y vendaje: los **vigentes al cobrar** (no los del momento de reservar).
- La cajera puede ajustar las cantidades en el mostrador si el cliente pide más o menos; la venta registra lo realmente entregado.
- Flujo típico de ≤ 3 toques: **Entregar → método de pago → Cobrar**.
- Al cobrar se crea la venta con `reservaId` y la reserva pasa a **ENTREGADA** en la misma transacción.
- Si la reserva no está en la lista (el cliente llega sin avisar), la cajera puede buscarla por nombre o celular desde la pantalla de cobro.

### 6.4 No vino
- En una reserva CONFIRMADA cuya hora límite ya pasó, la cajera puede marcar **"No vino"**: pasa a VENCIDA y libera el cupo (lo mismo que hace la tarea automática de SPEC-011, pero manual).

## 7. Reglas
- **Concurrencia:** si dos cajeras atienden la misma reserva, solo la primera acción vale; la segunda recibe 409 "Esta reserva ya fue atendida por {nombre}" y la lista se actualiza.
- **Anulación de una venta de reserva (SPEC-006):** al aprobarse la anulación, si es el mismo día y no pasó la hora límite, la reserva vuelve a **CONFIRMADA** y se quita el vínculo con la venta; si no, pasa a **CANCELADA** con el motivo "Venta anulada". Queda registrado en el historial de la reserva.
- **Aviso de stock (E9):** si una venta de mostrador deja lo disponible por debajo de lo confirmado, la caja muestra: "Faltan N panes [tipo] para cubrir las reservas confirmadas de hoy". Nunca bloquea la venta.
- La reserva **no** afecta caja, turnos ni arqueo hasta que se cobra.
- Toda acción (confirmar, rechazar, entregar, no vino) guarda quién la hizo y cuándo.

## 8. Modelo de datos (solo se agrega, E12)
Campos en `Reserva` que esta spec necesita (si SPEC-011 ya los crea, no se duplican):
| Campo | Tipo | Nota |
|---|---|---|
| `listoA` | `DateTime?` | Hora en que estará listo; null = "ahora" |
| `atendidaPorId` | `Int?` | Usuario que confirmó o rechazó |
| `atendidaEn` | `DateTime?` | |
| `motivoRechazo` | `String?` | |
| `notaCajera` | `String?` | Para "Confirmar con cambios" |
| `confirmadaConCambios` | `Boolean` @default(false) | |
| `ventaId` | `Int?` @unique | Venta que la entregó |

En `Venta`: `reservaId Int? @unique` (opcional; las ventas existentes quedan en null).
Nueva tabla `HistorialReserva` (reservaId, estadoAnterior, estadoNuevo, usuarioId, motivo, creadaEn) para auditar los cambios de estado.
En `ConfiguracionNegocio` (o equivalente): `minutosRecordatorioReserva Int @default(5)`.

## 9. Endpoints
| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/api/caja/reservas/resumen` | CAJERO, ADMIN | Liviano para la consulta periódica: `{ pendientes, ultimaReservaId, ultimaCreadaEn }` |
| GET | `/api/caja/reservas?estado=&fecha=` | CAJERO, ADMIN | Lista con detalle |
| POST | `/api/caja/reservas/:id/confirmar` | CAJERO, ADMIN | `{ listoA?: string, lineas?: [{tipoPanId, cantidad}], nota? }` |
| POST | `/api/caja/reservas/:id/rechazar` | CAJERO, ADMIN | `{ motivo }` |
| POST | `/api/caja/reservas/:id/no-vino` | CAJERO, ADMIN | Solo si la hora límite pasó |
| POST | `/api/ventas` | CAJERO | Se amplía con `reservaId` opcional (SPEC-004) |

Errores (en español):
- 409 "Esta reserva ya fue atendida por {nombre}"
- 409 "No alcanza el pan: disponible {N} {tipo}"
- 400 "La hora de listo no puede ser después de la hora límite de retiro"
- 400 "Solo puedes reducir cantidades al confirmar con cambios"
- 400 "Escribe el motivo del rechazo"
- 409 "Abre la caja antes de entregar una reserva"
- 409 "La reserva no está confirmada"

## 10. Pantallas y diseño
- Usa el design system de SPEC-008. Animaciones sutiles para la llegada de una reserva (la tarjeta entra desde arriba) que respetan `prefers-reduced-motion`.
- Proceso visual de CLAUDE.md: sin capturas; se implementa, se indica cómo verlo y se espera el "aprobado" del responsable.

## 11. Fuera de alcance
- Notificaciones push con la pantalla apagada (SPEC-016).
- Avisar al cliente por WhatsApp o correo automáticamente (podría ir en SPEC-013 con Make.com).
- Pago anticipado de reservas.

## 12. Checklist de verificación
- [ ] Una reserva nueva hace sonar y vibrar la caja, muestra el toast y sube el contador en menos de 20 segundos.
- [ ] El sonido se puede desactivar y la preferencia se mantiene en ese dispositivo.
- [ ] Una reserva pendiente por más de 5 minutos repite el recordatorio.
- [ ] Con una venta en curso, el aviso no interrumpe el cobro.
- [ ] Confirmar "Listo ahora" y "Listo a las HH:MM" se refleja en el portal del cliente.
- [x] Confirmar con cambios solo permite bajar cantidades y el cliente lo ve.
- [x] Rechazar exige motivo y el cliente lo ve.
- [ ] "Entregar" abre el cobro prellenado y se cobra en ≤ 3 toques; la venta queda con reservaId y la reserva ENTREGADA.
- [x] El cobro usa el precio vigente, no el del momento de reservar.
- [x] Dos cajeras confirmando la misma reserva: solo una lo logra; la otra ve el 409.
- [x] Anular la venta de una reserva la devuelve a CONFIRMADA (mismo día) o la deja CANCELADA.
- [x] "No vino" solo aparece pasada la hora límite y libera el cupo.
- [x] El aviso de stock frente a reservas aparece sin bloquear la venta.
- [x] Todo cambio de estado queda en HistorialReserva.
- [x] Las pruebas existentes siguen pasando.

_22/12/2026: implementada. Pruebas: shared 199, backend 229 (12 nuevas del mostrador), frontend 57. Lo marcado está cubierto por pruebas automáticas; el resto (sonido, vibración, aviso, recordatorio, cobro en ≤ 3 toques y lo que ve el cliente) lo revisa el responsable según el proceso visual de CLAUDE.md._

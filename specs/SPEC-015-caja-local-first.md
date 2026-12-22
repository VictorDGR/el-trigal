# SPEC-015 — Caja local-first (vender sin conexión)

**Estado:** APROBADA (por el responsable, 22/12/2026, con la revisión L1–L10 y sus agregados)
**Constitución:** Enmienda 1 — E2, E8, E12; §4.3 (cálculo en `/shared`), §4.4 (el stock nunca bloquea)
**Depende de:** SPEC-003 (turnos), SPEC-004 (cobro), SPEC-005 (carros), SPEC-012 (reservas), SPEC-013/014 (auditoría y cierre de día)

## Decisiones del responsable sobre la revisión (22/12/2026)
- **L1, L5, L6, L7, L8, L9:** de acuerdo.
- **L2 y L3:** de acuerdo, con este cambio: la corrección del reloj usa la **diferencia con la hora del servidor medida en la última conexión exitosa** (guardada en el dispositivo). Si nunca hubo medición, se usa la hora del dispositivo y se marca `relojDudoso`. (Reemplaza la medición por lote de L3.)
- **L4:** de acuerdo, y además: en la caja, la venta rechazada se muestra en rojo con el aviso **"Esta venta no se pudo registrar (turno ya cerrado). Avisa al administrador"**; en **Admin → Sincronización** el admin puede **registrarla en un turno abierto o en uno nuevo de ajuste**, dejando nota.
- **L10:** `idb` 8.0.4.
- **Almacenamiento persistente por HTTP:** anotado en §14 (Riesgos) y en SPEC-016 como pendiente.

### Cómo queda definido (Claude, a partir de las decisiones)
- **Reloj:** el dispositivo mide `desfaseMs = hora del servidor − hora del dispositivo` en cada respuesta de `GET /api/salud` (que ahora devuelve la hora del servidor) y la guarda. Cada venta o carro guarda `creadaEnDispositivo` y el `desfaseMs` conocido en ese momento (o nada). El servidor usa `creadaEnDispositivo + desfaseMs` como hora real; sin desfase usa la hora del dispositivo y marca `relojDudoso`. También marca `relojDudoso` si el desfase pasa de 10 min.
- **Registrar un rechazo (L4):** solo en un turno **abierto del mismo cajero** (la plata está con él) o en un **turno de ajuste**: un turno nuevo del mismo cajero, creado ya **CERRADO**, con efectivo inicial 0 y arqueo sin diferencia (no genera `TURNO_CERRADO` ni `DESCUADRE`), marcado `esAjuste`. La venta se guarda con los datos del dispositivo (mismo recálculo de §8, sin exigir el precio vigente) y el rechazo queda **resuelto** con la nota y el id de la venta. Si el día está cerrado, cuenta como "tras cierre" (§8).

## 0. Revisión antes de implementar (Claude, 22/12/2026)
Al comparar la spec con lo ya implementado aparecieron estos puntos. Cada uno trae lo que recomiendo. No escribí código: espero tus decisiones.

| # | Punto | Qué pasa | Recomiendo |
|---|---|---|---|
| L1 | Un solo camino para la venta (§3) | Hoy `POST /api/ventas` cobra con el **precio del servidor**. Si con conexión la venta va por ahí y sin conexión va por `/api/sync/ventas` con el precio del dispositivo, hay **dos caminos** con reglas distintas. | **Toda venta de mostrador** se guarda en IndexedDB y sale por `POST /api/sync/ventas` (con conexión, un lote de 1, enseguida). Así se aplican siempre las reglas de §8. `POST /api/ventas` queda para **"Entregar" una reserva** (necesita conexión) y acepta `uuid` opcional. La respuesta de sync devuelve la venta guardada (para el detalle) y el aviso de reservas de E9 cuando lo hay. |
| L2 | Fecha y hora de una venta o carro sincronizado tarde | La spec guarda `creadaEnDispositivo`, pero no dice qué día de negocio (`fechaNegocio`) ni qué `creadaEn` llevan. Hoy los dos salen de la hora del servidor. | `fechaNegocio` y `creadaEn` (y `registradoEn` del carro) salen de la **hora del dispositivo** (corregida, L3). `sincronizadaEn` = hora del servidor. Así una venta de las 23:50 sincronizada a las 00:10 cuenta en su día real. |
| L3 | Reloj dudoso (§8) | "Si difiere más de 10 min de la hora del servidor al sincronizar en línea": falta cómo se mide. | Cada lote manda `enviadoEnDispositivo` (reloj del dispositivo al enviar). Diferencia = `enviadoEnDispositivo − hora del servidor`. Si pasa de 10 min → `relojDudoso = true` y las horas del lote se **corrigen** restando esa diferencia antes de validar el turno y elegir el día. No se rechaza nada por el reloj. |
| L4 | La venta llega con el turno **ya cerrado** | La spec asume que el turno sigue abierto. Puede estar cerrado si la cajera cerró la caja desde **otro** dispositivo (o pestaña sin las pendientes). Aceptarla cambiaría un arqueo ya cerrado y ya enviado a Make. | **RECHAZADA** "El turno ya estaba cerrado", a `SincronizacionRechazo` con todo el payload. El admin la revisa en Admin → Sincronización. |
| L5 | 409 "Tienes N ventas sin sincronizar" al cerrar caja (§10) | El servidor **no puede saber** qué tiene la cola del dispositivo. | El bloqueo lo hace **la caja** (el botón "Cerrar caja" queda deshabilitado con ese texto). Se quita el 409 de la tabla de errores del servidor. L4 cubre el caso de otro dispositivo. |
| L6 | Carros que llegan después del cierre del día | §8 solo habla de ventas. SPEC-014 bloquea crear carros con el día cerrado. | Aceptarlos igual que las ventas: agregar `Carro.sincronizadoTrasCierre Boolean @default(false)` y contarlos en la AUDITORIA `VENTAS_TRAS_CIERRE` ("N ventas y M carros del {fecha} llegaron después del cierre"). |
| L7 | Venta **con conexión** y día cerrado | SPEC-014 (C4) bloquea vender con el día cerrado. Con L1 la venta va por sync, que acepta lo que llega después del cierre. | El servidor acepta y marca todo lo que llega por sync (como dice §8). Además, **con conexión** la caja ya sabe que el día está cerrado (lo trae el catálogo / la consulta de salud) y **no deja cobrar**, con el mensaje de SPEC-014. Así solo entra "tras cierre" lo que se cobró de verdad sin conexión. |
| L8 | Precio válido (§8–§9) | Falta definir con qué se compara y cuánto es "la diferencia en Bs". | Se compara el **trío** precio + vendaje + umbral de ese tipo con `HistorialPrecio`, con vigencia que se cruce con [apertura del turno, ahora]. `diferenciaPrecioCentavos` = Σ panes pagados × (precio vigente al sincronizar − precio del dispositivo). `HistorialPrecio.cambiadoPorId` es **opcional** (vacío en la fila inicial que crea la migración). |
| L9 | Correo de `VENTAS_TRAS_CIERRE` | No dice si manda correo. | Agregarlo al filtro de correos de Auditoría en Make (≈ 6 créditos, es raro). Lo cambio por MCP. |
| L10 | Dependencia `idb` (§11) | Hay que fijar versión. | `idb` **8.0.4** (la última estable hoy). La anoto en CLAUDE.md. |

**Notas técnicas (no necesitan decisión):**
- Por `http://IP-LOCAL` (celular) el navegador **no da** `crypto.randomUUID`, Web Locks ni `navigator.storage.persist()` (exigen HTTPS o localhost). Uso alternativas: UUID v4 con `crypto.getRandomValues` (sí está), candado en IndexedDB (§7 ya lo prevé) y el almacenamiento persistente solo donde exista (en el celular, desde SPEC-016).
- Un 401 por sesión vencida **no borra la cola**: hoy un 401 cierra la sesión; la cola queda guardada por cajero y se sincroniza al volver a entrar con el PIN (o como admin).
- El stock y el aviso de reservas (E9) sin conexión se calculan con el último dato del servidor + lo pendiente, marcados "aproximado".

## 1. Objetivo
Que la cajera **siga cobrando y registrando carros aunque se corte la conexión** con el servidor, y que al volver todo se sincronice **sin perder ni duplicar** ninguna venta.

## 2. Contexto importante
- En **local** (servidor en la PC del negocio), la caja depende del WiFi del local, no de internet. El modo sin conexión cobra sentido real con el sistema **en la nube** (SPEC-016), pero se construye y prueba ahora (E8).
- **La pestaña debe estar abierta.** Por `http://IP-LOCAL` el navegador no permite que la app se abra sin red desde cero (Service Worker requiere HTTPS). Si la pestaña de la caja ya está abierta, funciona sin conexión. Con HTTPS (SPEC-016), la app también podrá abrirse sin conexión. En `http://localhost` (PC) ya funciona completo.

## 3. Principio: siempre local primero
- **Toda** venta y todo carro se guarda primero en el dispositivo (IndexedDB) con un **UUID generado en el dispositivo**, y después se envía al servidor. Con conexión, el envío es inmediato (la cajera no nota diferencia); sin conexión, queda en cola.
- Un solo camino de código para con y sin conexión (no hay "modo offline" aparte).
- El servidor es **idempotente por UUID**: si la misma venta llega dos veces, se guarda una sola vez y responde igual.
- **Nada se descarta en silencio** (E8): lo que el servidor rechaza queda guardado para revisión.

## 4. Requisitos para operar sin conexión
- La cajera debe haber **iniciado sesión y abierto turno con conexión**.
- Al abrir turno (y cada vez que hay conexión) se descarga y guarda en el dispositivo el **catálogo**: tipos de pan con precio, vendaje, umbral y panes por lata, y los **clientes** (id, nombre, celular) para poder elegirlos sin conexión.
- Se pide al navegador almacenamiento persistente (`navigator.storage.persist()`), para que no borre la cola por falta de espacio.

## 5. Qué funciona sin conexión
| Operación | Sin conexión |
|---|---|
| Cobrar venta (Normal, Hamburguesa, Ambos; por cantidad o por Bs) | ✅ |
| Elegir un cliente ya registrado | ✅ (del catálogo guardado) |
| Registrar carro | ✅ (número asignado al sincronizar) |
| Ver ventas del turno (incluye las pendientes) | ✅ |
| Ver stock del día | ⚠️ Aproximado: último dato del servidor + lo local pendiente, con aviso |
| Registrar cliente nuevo | ❌ |
| Entregar / confirmar / rechazar reservas | ❌ |
| Solicitar anulación | ❌ |
| Abrir o cerrar caja | ❌ (cerrar exige todo sincronizado) |
| Login, admin, reportes, portal | ❌ |
Las opciones que no funcionan se muestran deshabilitadas con el texto "Necesita conexión".

## 6. Indicador de conexión (siempre visible en la caja)
- 🟢 **En línea**
- 🔄 **Sincronizando · N**
- 🟠 **Sin conexión · N pendientes** (se puede seguir cobrando)
- 🔴 **N rechazadas · revisar** (toca para ver el detalle)
- Detección: no basta `navigator.onLine`. Se consulta `/api/salud` cada 15 s, más el resultado de cada envío. Se considera "sin conexión" tras un fallo o timeout de 5 s.
- Aviso si hay pendientes y la cajera intenta cerrar sesión o la pestaña: "Tienes N ventas sin sincronizar. No cierres ni borres los datos del navegador".

## 7. Sincronización
- Se dispara: al recuperar conexión, cada 15 s mientras haya pendientes, al abrir la app y con el botón "Sincronizar ahora".
- Envía en **lotes de hasta 50**, en el orden en que se crearon en el dispositivo.
- Si hay varias pestañas abiertas, solo una sincroniza a la vez (Web Locks API; si no existe, un candado simple en IndexedDB).
- **Sesión vencida:** si el token expiró, se pide el PIN (con conexión) y se sincroniza. Las ventas pendientes solo las puede sincronizar **el mismo cajero** o un **admin** desde ese dispositivo ("Sincronizar como admin"), por ejemplo si el cajero fue desactivado.
- Cada respuesta del servidor indica, por UUID: `GUARDADA`, `YA_EXISTIA` (duplicado, se trata como guardada) o `RECHAZADA` (con motivo). Las guardadas se marcan sincronizadas en el dispositivo; las rechazadas quedan visibles en 🔴.

## 8. Reglas del servidor al sincronizar
- **Idempotencia:** `Venta.uuid` y `Carro.uuid` son únicos. Si el UUID ya existe → `YA_EXISTIA`, sin crear nada.
- **Bloqueo por cajero:** la sincronización toma el mismo bloqueo por cajero que hoy usa la venta en línea (espacio de candado 3) y procesa el lote **en orden y dentro de ese bloqueo**, para que no se mezcle con ventas en línea del mismo cajero.
- **Turno:** la venta debe pertenecer a un turno del mismo cajero que estaba abierto a la hora de la venta (`turno.abiertoEn ≤ hora corregida ≤ ahora + 5 min`). Si ese turno **ya está cerrado** → `RECHAZADA` "El turno ya estaba cerrado" (L4).
- **Precio (respetar el precio local, E8):**
  - El servidor recalcula con `calcularVenta` de `/shared` usando el **precio, vendaje y umbral que tenía el dispositivo** (snapshot) y verifica que el monto y los panes coincidan (evita datos alterados).
  - Ese snapshot debe corresponder a un precio que estuvo **vigente desde la apertura del turno** (tabla `HistorialPrecio`, §9). Si coincide con el vigente → normal. Si es un precio anterior que estuvo vigente → se acepta, se marca `diferenciaPrecio = true` y se registra la diferencia en Bs. Si nunca existió → `RECHAZADA` ("Precio no válido").
- **Stock:** nunca bloquea (§4.4).
- **Día ya cerrado (SPEC-014):** la venta se **acepta** igual, se marca `sincronizadaTrasCierre = true` y se genera `AUDITORIA` / `VENTAS_TRAS_CIERRE` con la cantidad y el monto. El admin ve "N ventas del {fecha} llegaron después del cierre: reabre el día y vuelve a cerrarlo". Los **carros** que llegan con el día cerrado se aceptan igual y se marcan `sincronizadoTrasCierre` (L6). Con conexión, la caja no deja cobrar ni registrar carros si el día está cerrado (L7).
- **Hora del dispositivo:** se guarda `creadaEnDispositivo`; `fechaNegocio`, `creadaEn` (y `registradoEn` del carro) salen de la hora corregida (L2). Sin medición del desfase, o con un desfase de más de 10 min, se marca `relojDudoso = true` (no se rechaza) y aparece en el panel.
- **Carros:** el número del día se asigna al sincronizar, en el orden de `creadaEnDispositivo` de los carros que llegan en ese lote. La pantalla muestra "Carro (nro. al sincronizar)" hasta entonces.
- **Rechazo:** todo lo rechazado se guarda en `SincronizacionRechazo` con el payload completo, el motivo y el cajero. El admin lo revisa en "Admin → Sincronización" y puede marcarlo como resuelto (por ejemplo, registrándolo a mano). Nunca se borra.

## 9. Modelo de datos (solo se agrega, E12)
- `Venta`: `uuid String? @unique`, `origen` (ONLINE | OFFLINE) @default(ONLINE), `creadaEnDispositivo DateTime?`, `sincronizadaEn DateTime?`, `diferenciaPrecio Boolean @default(false)`, `diferenciaPrecioCentavos Int?`, `sincronizadaTrasCierre Boolean @default(false)`, `relojDudoso Boolean @default(false)`. Las ventas existentes quedan con `uuid` null.
- `Carro`: `uuid String? @unique`, `creadoEnDispositivo DateTime?`, `sincronizadoEn DateTime?`, `sincronizadoTrasCierre Boolean @default(false)` (L6), `relojDudoso Boolean @default(false)`.
- `Turno`: `esAjuste Boolean @default(false)` (L4).
- `HistorialPrecio`: id, tipoPanId, precioCentavos, vendajePorcentaje, umbralVendajeCentavos, vigenteDesde, vigenteHasta?, cambiadoPorId? (vacío en la fila inicial, L8). Se llena con el precio actual al migrar y cada vez que el admin cambia un precio o vendaje (misma transacción).
- `SincronizacionRechazo`: id, tipo (VENTA | CARRO), uuid, payload (Json), motivo, cajeroId, dispositivo?, creadoEn, resuelto (Bool), resueltoPorId?, resueltoEn?, notaResolucion?, ventaId? (venta registrada al resolver, L4).
- Subtipo de AUDITORIA nuevo: `VENTAS_TRAS_CIERRE`.

## 10. Endpoints
| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/api/sync/catalogo` | CAJERO, ADMIN | Tipos de pan con precio vigente + clientes (id, nombre, celular) |
| POST | `/api/sync/ventas` | CAJERO (mismo cajero) o ADMIN | Lote ≤ 50; respuesta por UUID |
| POST | `/api/sync/carros` | CAJERO, ADMIN | Lote ≤ 50; respuesta por UUID con el número asignado |
| GET | `/api/admin/sync/rechazos?resuelto=` | ADMIN | Lista |
| POST | `/api/admin/sync/rechazos/:id/resolver` | ADMIN | `{ nota }` |
| POST | `/api/admin/sync/rechazos/:id/registrar` | ADMIN | `{ destino: "TURNO_ABIERTO" \| "AJUSTE", nota }`: registra la venta rechazada (L4) |
| GET | `/api/admin/sync/marcadas` | ADMIN | Ventas con diferencia de precio, reloj dudoso o llegadas tras el cierre |
- La venta en línea (`POST /api/ventas`) también acepta `uuid` y queda idempotente.
- Errores: 400 "Lote demasiado grande (máx. 50)", 403 "Solo el mismo cajero o un admin puede sincronizar estas ventas". El aviso "Tienes N ventas sin sincronizar. Conéctate para cerrar caja" lo muestra la caja, que deshabilita "Cerrar caja" (L5).

## 11. Dependencia nueva (para aprobar)
- **`idb`** (frontend): envoltorio mínimo y muy usado sobre IndexedDB con promesas y tipos de TypeScript. Justificación: la API nativa de IndexedDB es verbosa y basada en eventos, lo que facilita errores justo donde no podemos permitirlos (perder ventas). Alternativa considerada: Dexie (más funciones de las que necesitamos y más pesada). Fijar versión en CLAUDE.md.

## 12. Diseño
- Design system de SPEC-008. El indicador de §6 en la barra superior de la caja. Las ventas pendientes se ven en "Mis ventas" con un ícono de reloj; las rechazadas, en rojo.
- Proceso visual de CLAUDE.md (sin capturas; revisión y "aprobado" del responsable).

## 13. Cómo probarlo en local
- En la PC (`http://localhost:3000`): DevTools → Network → "Offline", o detener el servidor.
- En el celular (`http://IP:3000`): con la caja ya abierta, apagar el WiFi o detener el servidor.

## 14. Riesgos conocidos
- Si se **borran los datos del navegador** o se **pierde el celular** con ventas pendientes, esas ventas se pierden (el servidor nunca las recibió). Mitigación: indicador siempre visible, aviso al cerrar la pestaña y almacenamiento persistente. Recomendación operativa: no usar modo incógnito en la caja.
- Hasta SPEC-016, la app no se puede **abrir desde cero** sin conexión por `http://IP`.
- Por `http://IP` (celular) el navegador **no da almacenamiento persistente** (`navigator.storage.persist()` exige HTTPS): si el celular se queda sin espacio, el navegador podría borrar la cola. Se resuelve con HTTPS en SPEC-016 (anotado allí como pendiente). En la PC (`http://localhost`) sí funciona.

## 15. Fuera de alcance
- Reservas, clientes nuevos, anulaciones y cierre de caja sin conexión.
- Sincronización entre dispositivos sin servidor.

## 16. Checklist de verificación
- [x] Sin conexión, la cajera cobra Normal, Hamburguesa y Ambos con el mismo cálculo y la misma rapidez que en línea. *(Un solo camino, `armarVentaLocal` con `calcularLinea`; pruebas en shared. Falta verlo en el celular.)*
- [x] Al volver la conexión, todo se sincroniza solo y el indicador vuelve a "En línea". *(Motor: pruebas en frontend.)*
- [x] Enviar dos veces el mismo lote no duplica ninguna venta (prueba automática).
- [x] Un corte a mitad de una sincronización no pierde ni duplica ventas.
- [x] Si el admin cambió el precio mientras la caja estaba sin conexión, la venta se guarda con el precio local y queda marcada la diferencia en Bs.
- [x] Una venta con un precio que nunca existió se rechaza y aparece en Admin → Sincronización.
- [x] No se puede cerrar caja con ventas pendientes. *(Lo bloquea la caja, L5.)*
- [x] Ventas que llegan después del cierre del día se aceptan, se marcan y generan la alerta al admin (también los carros, L6; correo en Make, L9).
- [x] Un carro registrado sin conexión recibe su número al sincronizar.
- [x] Con dos pestañas abiertas, no se sincroniza dos veces a la vez. *(Web Locks o candado en IndexedDB.)*
- [x] Con la sesión vencida, pide el PIN y sincroniza; un admin puede sincronizar las de un cajero desactivado (Admin → Sincronización → "Sincronizar como admin").
- [ ] Las opciones que necesitan conexión se ven deshabilitadas con "Necesita conexión". *(Implementado; espera la revisión visual.)*
- [x] Las pruebas existentes siguen pasando (shared 218, backend 272, frontend 65).
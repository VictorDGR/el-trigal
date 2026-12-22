# SPEC-013 — Automatización con Make.com (outbox, eventos, cierre automático y resumen parcial)

**Estado:** APROBADO (escrito por el responsable; actualizado el 22/12/2026 con el resumen parcial y la revisión §0). Lo marca APROBADA solo el responsable.
**Constitución:** Enmienda 1 — E2 (tareas idempotentes, secretos), E5 (IA), E6 (privacidad), E7 (outbox), E12
**Depende de:** SPEC-003 (turnos y arqueo), SPEC-006 (anulaciones), SPEC-007 (admin), SPEC-009 (vínculos), SPEC-011 (tareas `/api/tareas/*`)
**La usa:** SPEC-014 (contenido del cierre de día, del resumen parcial y del informe IA)

---

## 0. Revisión contra lo implementado y la Constitución (Claude, 22/12/2026), para decidir antes de aprobar
Cada punto trae la opción que recomiendo.

| # | Punto | Qué choca o falta | Recomiendo |
|---|---|---|---|
| M1 | Nombres de cajeros en eventos que van a la IA | E6.3: el nombre real del cajero **puede ir a Make**, pero al **prompt de la IA** solo va "Cajero #ID". `CIERRE_DIA` y `RESUMEN_PARCIAL` pasan por la IA en Make. | En `CIERRE_DIA` y `RESUMEN_PARCIAL` los cajeros van **solo como "Cajero #ID"**, también la lista de turnos abiertos. Si el correo al dueño necesita nombres, se los da la tabla de equivalencias que el dueño ya conoce, o se pone en SPEC-014. En `TURNO_CERRADO`, `DESCUADRE` y `AUDITORIA`, que no van a la IA, sí va el nombre real. |
| M2 | Textos libres en el payload | `observacion` del cierre de turno y `motivo` de una anulación son **texto libre**: un cajero puede escribir ahí el nombre o el celular de un cliente, y E6.1 exige una lista cerrada de campos sin datos de clientes. | **No enviar textos libres** a Make. En su lugar se envía `tieneObservacion: true/false` y "Ver en el sistema" (el admin lo lee en `/admin`). |
| M3 | Cantidad de intentos | La spec lista **6 esperas** (1, 5, 15, 60, 180, 360 min) y dice "máximo 6 intentos": con 6 intentos solo se usan 5 esperas. | **1 envío inicial + 6 reintentos** con esas 6 esperas (7 envíos en total, unas 10 h 40 min). Después → FALLIDO. |
| M4 | Orden con SPEC-014 | El cierre automático (§5), "Cerrar día ahora" y el resumen parcial necesitan el **consolidado y la tabla de cierres de SPEC-014**, que todavía no existen. | SPEC-013 implementa el **outbox completo** (tabla, tarea, reintentos, panel, prueba de conexión) y los eventos `TURNO_CERRADO`, `DESCUADRE`, `AUDITORIA` y `PRUEBA`, junto con la configuración (umbral, horas de cierre y minutos entre resúmenes) y la tabla `ResumenParcial`. El **cierre automático, "Cerrar día ahora", `CIERRE_DIA` y el botón de resumen parcial** se activan al implementar **SPEC-014**, que provee el cálculo. Hasta entonces esos botones no se muestran. |
| M5 | Consumo del plan gratuito de Make | El plan **Free** da **1.000 créditos al mes**, **2 escenarios activos** y **1 data store de 1 MB** ([precios de Make](https://make.com/pricing), [comunidad de Make](https://community.make.com/t/max-number-of-scenarios-operations-in-free-plan/16537)). Cada evento gasta unos 5–7 créditos: webhook, data store (buscar y guardar), Sheets, Gmail y respuesta. El cierre con IA y PDF/Word gasta más, unos 10–15. | **Estimación mensual** (2 turnos por día): turnos ≈ 30 × 2 × 6 = 360; cierres ≈ 30 × 15 = 450; auditorías y descuadres ≈ 60. Total **≈ 870 créditos**, justo debajo del límite. **Con 2 resúmenes parciales por día** se suman ≈ 900 y **se pasa del plan gratuito.** Recomiendo: dejar el anti-duplicados **solo en el backend** (ya es idempotente y ahorra 2 créditos por evento) y **avisar en el panel** cuántos envíos lleva el mes. Si se usan resúmenes parciales a diario, hace falta el plan pagado (Core). Hay que revisar el precio vigente en make.com/pricing. |
| M6 | Respuesta del webhook | Según [Apify](https://help.apify.com/en/articles/11169468-troubleshooting-webhook-timeouts-when-running-actors-in-make), Make da **unos 10 s** para responder un webhook (las fuentes no coinciden, ver [Hookdeck](https://hookdeck.com/webhooks/make/guide-duplicates-ordering-retries-timeouts)). La IA y el PDF tardan más que eso. | Para SPEC-013, Make responde **200 apenas recibe** el evento, y lo demás sigue en segundo plano. El modo `RESPUESTA_DIRECTA` de SPEC-014 probablemente **no alcance** con la IA; se decide allí (recomendaré `CALLBACK` también en local). |
| M7 | Encabezado del secreto | Make solo lee los encabezados si se activa **"Get request headers"** en el módulo Custom webhook ([ayuda de Make](https://help.make.com/webhooks)). | Incluirlo en la guía (§9, paso 1). |
| M8 | Concurrencia de la tarea | "Con bloqueo" sin definir. | La tarea toma el **bloqueo de PostgreSQL espacio 8** (en uso: 3 a 7) y marca los envíos que procesa. Dos ejecuciones a la vez: la segunda no hace nada. |
| M9 | "Ventas en curso no incluidas" (resumen parcial) | Una venta se registra entera o no se registra, así que no existen "ventas en curso". | Reemplazar por: "las ventas de los **turnos abiertos** hasta la hora de corte **sí se incluyen**; se indica cuántos turnos siguen abiertos". |
| M10 | Auditoría "cliente vinculado" | En SPEC-009 un cliente queda vinculado por dos caminos: lo aprueba el admin, o se crea solo con "Soy nuevo". | Enviar `CLIENTE_VINCULADO` en **los dos casos**, con `como: "APROBADO_POR_ADMIN" \| "CLIENTE_NUEVO"` y solo "Cliente #ID". |
| M11 | Dónde va la configuración | Tabla nueva `ConfiguracionAutomatizacion`. | Bien como tabla aparte (fila única, `id = 1`), con valores por defecto si no existe, igual que `ConfiguracionNegocio`. |

---

## 1. Objetivo
Que los hechos importantes del negocio (cierres de turno, descuadres, cambios sensibles, resúmenes parciales y el cierre del día) se envíen automáticamente a Make.com para archivarlos en Google Sheets y avisar al dueño por correo, **sin que una falla de internet o de Make.com afecte nunca a la caja**.

## 2. Principio (E7)
Cada evento se guarda en la tabla `EnvioExterno` **en la misma transacción** que el hecho que lo genera (cerrar turno, cambiar precio, etc.). El envío real lo hace después una tarea programada. Si Make.com falla, el hecho queda guardado igual y el envío se reintenta.

## 3. Eventos

| Evento | Cuándo se genera | Contenido (lista cerrada de campos, E6) |
|---|---|---|
| `TURNO_CERRADO` | Al cerrar un turno | turnoId, fecha, cajero (nombre real), abierto/cerrado (hora), efectivo inicial, ventas efectivo, ventas QR, n.º de ventas, efectivo esperado, contado, diferencia, `tieneObservacion` (M2) |
| `DESCUADRE` | Al cerrar un turno con \|diferencia\| ≥ umbral (por defecto Bs 5,00, editable) | Igual que TURNO_CERRADO + "sobra" o "falta" + umbral aplicado. Se genera **además** de TURNO_CERRADO |
| `AUDITORIA` | Ver subtipos | subtipo, fecha y hora, quién lo hizo (nombre real si es personal), detalle antes → después |
| `CIERRE_DIA` | Cierre automático o botón del admin (§5) | Consolidado definido en SPEC-014. Cajeros solo como "Cajero #ID" (M1) |
| `RESUMEN_PARCIAL` | Botón del admin "Enviar resumen hasta ahora" (§5.1) | El mismo consolidado de SPEC-014, calculado desde las 00:00 hasta la hora actual, con `parcial: true`, `hasta: "HH:MM"` y los turnos abiertos (cantidad y "Cajero #ID", M1). Las ventas de los turnos abiertos hasta la hora de corte se incluyen (M9) |
| `PRUEBA` | Botón "Probar conexión" | Solo `tipo`, `idEvento` y `generadoEn` |

Subtipos de `AUDITORIA`:
- `CAJERO_CREADO`, `CAJERO_DESACTIVADO` y `CAJERO_PIN_CAMBIADO` (nunca el PIN)
- `PRECIO_CAMBIADO` y `VENDAJE_CAMBIADO` (tipo de pan, valor anterior → nuevo)
- `CLIENTE_VINCULADO` (como "Cliente #ID", nunca su nombre, E6; con `como`, M10)
- `ANULACION_APROBADA` (venta #, monto, cajero que la pidió, admin que aprobó; sin el motivo, M2)
- `CIERRE_FORZADO` (lo agrega SPEC-014)

Todos los eventos llevan: `tipo`, `idEvento` (UUID), `claveIdempotencia`, `generadoEn` (America/La_Paz) y `negocio: "El Trigal"`.

## 4. Envío (tarea `/api/tareas/outbox`)
- Protegida con `Authorization: Bearer <TAREAS_SECRET>` (E2), como la tarea de SPEC-011. En local la dispara el intervalo interno cada minuto si `TAREAS_LOCALES=true`.
- Toma los envíos `PENDIENTE` cuyo `siguienteIntento` ya pasó, con el bloqueo del espacio 8, para que dos ejecuciones simultáneas no envíen lo mismo (M8).
- Hace `POST` a `MAKE_WEBHOOK_URL` (con `fetch` nativo) y estos encabezados:
  - `Idempotency-Key: <claveIdempotencia>` (por ejemplo, `turno-123`, `cierre-2026-12-22`, `parcial-2026-12-22-1430`, `auditoria-<uuid>`)
  - `X-Trigal-Secret: <MAKE_WEBHOOK_SECRET>`
- Respuesta 2xx → `ENVIADO`. Error, timeout (10 s) o no-2xx → se suma un intento, se guarda `ultimoError` y se programa el siguiente.
- **Reintentos (M3):** 1 envío inicial + 6 reintentos, con esperas de **1, 5, 15, 60, 180 y 360 minutos**. Después → `FALLIDO`.
- Un envío `FALLIDO` muestra una alerta en el panel del admin. No se avisa por correo, porque el correo depende justamente de Make.
- Si `MAKE_WEBHOOK_URL` está vacío, los eventos se guardan igual como `PENDIENTE` y el panel muestra "Automatización sin configurar".

### 4.1 Confirmación de Make (pedido del responsable, 22/12/2026)
- Un envío queda **ENVIADO solo si Make confirma**: respuesta 2xx con el cuerpo **"ok"**. Cualquier otra respuesta, **incluido un 200 "Accepted"** (Make lo recibió pero el escenario lo frenó: secreto incorrecto, escenario apagado o en cola) o un cuerpo vacío, **cuenta como fallo y se reintenta** con las esperas de siempre, con el error "Make respondió 200 "Accepted" sin confirmar: el escenario no lo procesó".
- Excepción: `CIERRE_DIA` / `RESUMEN_PARCIAL` en `RESPUESTA_DIRECTA` (local): la confirmación es el **análisis** (cualquier cuerpo 2xx que no sea "Accepted"); si no es un análisis válido queda `NO_RECIBIDO` (SPEC-014 §5).
- En Make, un evento **repetido** (ya está en el data store) responde **"ok"**, para que un reintento no se marque como fallo.
- Motivo: el 22/12/2026 cuatro eventos de producción se marcaron ENVIADO aunque el filtro del secreto los descartó. Prueba: `outbox.e2e-spec.ts` ("Accepted" o vacío → se reintenta; "ok" → ENVIADO).

## 5. Cierre del día: automático o manual (se activa con SPEC-014, M4)
- **Automático:** la tarea `/api/tareas/cierre-automatico` (cada 15 minutos) revisa si ya pasó la **hora de cierre** (por defecto **20:00**, editable por el admin; se puede desactivar).
  - Si todos los turnos del día están cerrados → cierra el día (SPEC-014) y genera `CIERRE_DIA`.
  - Si hay turnos abiertos → no cierra, reintenta a los 15 minutos y muestra al admin "Cierre pendiente: turno abierto de {cajero}".
  - A las **23:30**, si siguen abiertos → cierra igual, marcado "Cierre con turnos abiertos", y genera también `AUDITORIA` con subtipo `CIERRE_FORZADO`.
- **Manual:** botón **"Cerrar día ahora"** en el panel del admin, con las mismas validaciones y la opción "Cerrar igual" si hay turnos abiertos (pide confirmación).
- Un día **nunca se cierra dos veces** (único por fecha). Si el cierre automático y el botón coinciden, solo uno lo logra.
- **En local:** el cierre automático solo corre si la PC está encendida. Si estuvo apagada a las 20:00, se hace en cuanto arranca el servidor (para la fecha pendiente) o con el botón.

### 5.1 Resumen parcial (botón del admin; se activa con SPEC-014, M4)
- Botón **"Enviar resumen hasta ahora"** en el panel del admin, junto a "Cerrar día ahora". Pide confirmación con este texto: "Se enviará el análisis con los datos de hoy hasta las HH:MM. No cierra el día ni los turnos."
- **No** cierra el día, **no** cierra turnos, **no** bloquea el cierre automático de las 20:00 y no cambia nada de la caja.
- Se guarda una foto de los datos enviados en la tabla nueva `ResumenParcial`, para tener trazabilidad y para que el admin vea después qué se envió. No es inmutable como el cierre del día y no cuenta como cierre.
- Se puede enviar varias veces al día. Clave de idempotencia: `parcial-{fecha}-{HHmm}`.
- **Límite:** como máximo uno cada 15 minutos (configurable en Automatización), para no gastar créditos de Make.com ni de la IA (ver M5). Si se intenta antes: 429 "Ya enviaste un resumen a las HH:MM. Podrás enviar otro a las HH:MM."
- Si el día ya está cerrado, el botón no aparece.
- El cálculo del consolidado lo provee SPEC-014 (la misma función, con el parámetro "hasta"). Hasta que SPEC-014 esté implementada, el botón queda oculto; SPEC-013 deja listos el evento, la tabla y el endpoint.
- Cuando vuelva el análisis de la IA (mismos modos que SPEC-014), se muestra en el panel con la etiqueta "Resumen parcial hasta las HH:MM · Generado por IA".
- **Para que la IA compare bien,** el payload incluye lo vendido **hasta la misma hora** en los 7 días anteriores (no el total de esos días). Lo calcula SPEC-014 con la hora de cada venta (`Venta.creadaEn`).

## 6. Panel del admin: "Automatización"
- **Envíos:** lista con filtros (tipo, estado, fecha) que muestra tipo, clave, estado, intentos, siguiente intento y último error. Acciones: **Reintentar ahora** (vuelve a PENDIENTE sin perder el historial) y **Ver datos enviados**.
- **Configuración:** umbral de descuadre (Bs), hora de cierre automático, cierre automático activo o inactivo, hora de cierre forzado y minutos entre resúmenes parciales.
- **Probar conexión:** envía un evento `PRUEBA` y muestra si Make respondió 2xx.
- **Uso del mes (M5):** "Envíos este mes: N", como ayuda para no pasarse de los 1.000 créditos del plan gratuito de Make.
- **Botones** "Cerrar día ahora" y "Enviar resumen hasta ahora" (visibles desde SPEC-014), y la lista **"Resúmenes parciales de hoy"** con su hora y su estado de envío.
- **Contador** en el menú del admin con los envíos FALLIDOS.
- Pantalla con el design system de SPEC-008. Sigue el proceso visual de CLAUDE.md: sin capturas, se indica cómo verla y se espera el "aprobado".

## 7. Modelo de datos (solo se agrega, E12)
- **`EnvioExterno`:** id, tipo (enum `TipoEnvio`: `TURNO_CERRADO`, `DESCUADRE`, `AUDITORIA`, `CIERRE_DIA`, `RESUMEN_PARCIAL`, `PRUEBA`), subtipo?, claveIdempotencia @unique, payload (Json), estado (enum `EstadoEnvio`: PENDIENTE/ENVIADO/FALLIDO) @default(PENDIENTE), intentos @default(0), siguienteIntento, ultimoError?, codigoRespuesta?, creadoEn, enviadoEn?. Índice `@@index([estado, siguienteIntento])`.
- **`ConfiguracionAutomatizacion`** (fila única, `id = 1`): umbralDescuadreCentavos @default(500), horaCierre @default("20:00"), cierreAutomaticoActivo @default(true), horaCierreForzado @default("23:30"), minutosEntreResumenes @default(15).
- **`ResumenParcial`:** id, fecha (Date), hasta ("HH:MM"), payload (Json), creadoPorId → Usuario, creadoEn, envioExternoId → EnvioExterno (@unique).
- **Bloqueo nuevo:** espacio 8 (outbox, M8).
- **Variables de entorno nuevas** (en `.env.example`, sin valores): `MAKE_WEBHOOK_URL` y `MAKE_WEBHOOK_SECRET`. `TAREAS_SECRET` y `TAREAS_LOCALES` ya existen (SPEC-011).

## 8. Endpoints
| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| POST | `/api/tareas/outbox` | Tarea (secreto) | Procesa los envíos pendientes |
| POST | `/api/tareas/cierre-automatico` | Tarea (secreto) | Revisa la hora y cierra el día si corresponde (SPEC-014) |
| GET | `/api/admin/envios?tipo=&estado=&desde=&hasta=` | ADMIN | Lista y uso del mes |
| POST | `/api/admin/envios/:id/reintentar` | ADMIN | Vuelve a PENDIENTE |
| POST | `/api/admin/envios/prueba` | ADMIN | Evento PRUEBA (se envía al momento y devuelve el resultado) |
| GET/PATCH | `/api/admin/automatizacion` | ADMIN | Configuración |
| POST | `/api/admin/cierre-dia` | ADMIN | `{ fecha, forzar?: boolean }` (lógica de SPEC-014) |
| POST | `/api/admin/resumen-parcial` | ADMIN | Calcula hasta ahora, guarda `ResumenParcial` y crea el envío en la misma transacción (SPEC-014) |
| GET | `/api/admin/resumen-parcial?fecha=` | ADMIN | Lista los resúmenes del día con su análisis |

Errores: 401 "Tarea no autorizada" · 409 "Ese día ya fue cerrado" · 409 "Hay turnos abiertos: {cajeros}. ¿Cerrar igual?" · 400 "El umbral debe ser mayor a 0" · 400 "Hora inválida (usa HH:MM)" · 429 "Ya enviaste un resumen a las HH:MM. Podrás enviar otro a las HH:MM." · 409 "El día ya fue cerrado" (resumen parcial) · 404 "Envío no encontrado" · 409 "Solo se reintentan envíos fallidos o pendientes".

## 9. Guía para armar Make.com (la sigue el responsable)
Un **solo escenario** con un Router, para no pasar el límite de 2 escenarios activos del plan gratuito:
1. **Webhooks → Custom webhook.** Activar **"Get request headers"** en las opciones avanzadas (M7). Copiar la URL a `MAKE_WEBHOOK_URL`.
2. **Filtro de seguridad:** continuar solo si el encabezado `X-Trigal-Secret` es igual al secreto.
3. **Webhook response 200 enseguida** (M6), antes del trabajo lento.
4. *(Opcional, gasta 2 créditos por evento, M5)* **Data store "envios"** contra duplicados: buscar `Idempotency-Key` y, si ya existe, terminar. El backend ya evita duplicados; este paso es una segunda protección.
5. **Router** por `tipo`:
   - `TURNO_CERRADO` → Google Sheets, hoja "Turnos": agregar fila.
   - `DESCUADRE` → Sheets, hoja "Descuadres", y **Gmail** al dueño: "⚠️ Descuadre de Bs X en el turno de {cajero}".
   - `AUDITORIA` → Sheets, hoja "Auditoría", y Gmail solo para `PRECIO_CAMBIADO`, `ANULACION_APROBADA` y `CIERRE_FORZADO`.
   - `CIERRE_DIA` → se completa en SPEC-014 (IA + informe PDF/Word por correo).
   - `RESUMEN_PARCIAL` → el mismo flujo de IA + informe de SPEC-014, con el asunto "Resumen parcial de El Trigal hasta las HH:MM" y esta instrucción extra en el prompt de la IA: "Los datos son PARCIALES (el día no terminó). No concluyas sobre el total del día; analiza el ritmo hasta ahora, compáralo con el mismo horario de días anteriores si está en el payload y sugiere decisiones para lo que resta del día (por ejemplo, sacar otro carro)."
   - `PRUEBA` → nada.
- **Plantilla de Google Sheets** (columnas por pestaña):
  - **Turnos:** Fecha · Turno # · Cajero · Abrió · Cerró · Efectivo inicial · Ventas efectivo · Ventas QR · N.º ventas · Esperado · Contado · Diferencia · Con observación
  - **Descuadres:** Fecha · Turno # · Cajero · Diferencia · Sobra/Falta · Umbral
  - **Auditoría:** Fecha y hora · Subtipo · Hecho por · Detalle (antes → después)
  - **Cierres** (SPEC-014): Fecha · Total Bs · Panes · Efectivo · QR · Sobrante · Estado del análisis
- **Límites del plan gratuito y consumo estimado:** ver M5.

### 9.1 Cómo se armó (22/12/2026, con el MCP de Make)
- **Cuenta:** zona `us2.make.com`, team "My Team" (3667608). No se tocó el otro escenario de la cuenta ("Integration Gmail, Tools, Google Gemini AI, Telegram Bot").
- **Escenario:** "El Trigal - Eventos" (id 7554076). Queda **inactivo**: lo activa el responsable. El diseño está exportado en [`make/escenario-el-trigal.json`](../make/escenario-el-trigal.json), sin secretos, sin la URL y sin el correo.
- **Claves (22/12/2026):** `MAKE_WEBHOOK_SECRET` y `TAREAS_SECRET` se generaron con `crypto.randomBytes(48)` (64 caracteres cada una) y se escribieron en `backend/.env`, junto con `MAKE_WEBHOOK_URL` y `TAREAS_LOCALES=true`. Se reemplazó la clave anterior, que había quedado expuesta. El mismo `MAKE_WEBHOOK_SECRET` está en el filtro del módulo 2.
- **Data store** "envios" (id 234386, 1 MB), con la estructura "El Trigal - envio recibido" (id 631383).
- **Hoja** "El Trigal - Registro", en el Drive de "Victor's Google connection", con las pestañas Turnos, Descuadres, Auditoría y Cierres y los títulos de la §9 en la fila 1 (fila congelada). Se creó con un escenario temporal de un solo módulo (Google Sheets → Make an API call: `POST spreadsheets`), ejecutado una vez y **borrado** después.
- **Módulos:**
  1. **Custom webhook** "Eventos de El Trigal", con "Get request headers" = Sí (lo activó el responsable a mano: el MCP no permite cambiar opciones del webhook).
  2. **Webhook response 200** "Responder 200 enseguida", con un filtro que exige que el encabezado `x-trigal-secret` coincida con el secreto.
  3. **Data store → ¿Existe?** con la clave `{{1.claveIdempotencia}}`.
  4. **Data store → Guardar clave**, solo si era nueva.
  5. **Router "Por tipo de evento":**
     - Ruta 0, `TURNO_CERRADO`: **Fila en Turnos** (13 columnas; montos en Bs con 2 decimales; "Con observación" = Sí/No).
     - Ruta 1, `DESCUADRE`: **Fila en Descuadres** + **Gmail** al dueño: "⚠️ Descuadre de Bs X en el turno de {cajero}".
     - Ruta 2, `AUDITORIA`: **Fila en Auditoría** + **Gmail** al dueño solo para `PRECIO_CAMBIADO`, `ANULACION_APROBADA` y `CIERRE_FORZADO`.
- **Conexiones** (elegidas por el responsable, estado "ok"): "Victor's Google connection" (Sheets) y "Victor's Gmail connection" (Gmail). Hay dos conexiones de Gmail con ese nombre; se usa la más reciente (id 12905564).
- **Correo del dueño:** configurado en Make. No se guarda en el repositorio.
- **Ramas que no se crean:** `CIERRE_DIA` y `RESUMEN_PARCIAL` se agregan con SPEC-014 (Make no admite ramas vacías). Para la IA, el responsable pidió usar el token de su otro proyecto (la conexión de IA que ya existe en su cuenta). `PRUEBA` no tiene rama: recibe el 200 y termina.
- **Créditos usados al armarlo:** solo la ejecución única del escenario temporal. Cada evento real gasta unos 5 créditos (webhook, respuesta, 2 del data store y la fila), más 1 si envía correo.

## 10. Para el despliegue (SPEC-016)
- Verificar con qué frecuencia permite cron el plan de Vercel. Si el plan gratuito no permite cada minuto o cada 15 minutos, usar un servicio de cron externo que llame a `/api/tareas/*` con `TAREAS_SECRET`.

## 11. Dependencias nuevas propuestas
**Ninguna.** El envío usa `fetch` nativo de Node 22 y el UUID usa `crypto.randomUUID()`.

## 12. Fuera de alcance
- Avisos al cliente por WhatsApp o correo.
- El contenido del cierre de día, del resumen parcial y del análisis con IA (SPEC-014).

## 13. Checklist de verificación
- [x] Cerrar un turno crea TURNO_CERRADO en la misma transacción; si se revierte el cierre, no queda el envío.
- [x] Un arqueo con diferencia ≥ umbral crea además DESCUADRE.
- [x] Cambiar un precio o el vendaje, crear o desactivar un cajero, cambiar un PIN, vincular un cliente (los dos caminos) y aprobar una anulación crean su AUDITORIA.
- [x] Ningún payload contiene nombre, CI/NIT, celular, dirección ni correo de clientes, ni textos libres (M2); los eventos que van a la IA llevan solo "Cajero #ID" (M1).
- [x] Con Make.com caído, la caja funciona normal y los envíos se reintentan con las esperas definidas hasta FALLIDO.
- [x] Dos ejecuciones simultáneas de la tarea no envían el mismo evento dos veces.
- [x] El admin ve los envíos y el uso del mes, reintenta uno fallido y prueba la conexión.
- [x] La tarea sin el secreto responde 401.
- [ ] *(Con SPEC-014)* A la hora configurada, el día se cierra solo si los turnos están cerrados; si no, reintenta y a las 23:30 cierra forzado con aviso.
- [x] *(Con SPEC-014)* El botón "Cerrar día ahora" funciona y el día no se puede cerrar dos veces.
- [x] *(Con SPEC-014)* Si la PC estuvo apagada a la hora de cierre, el cierre pendiente se hace al arrancar.
- [x] *(Con SPEC-014)* El resumen parcial no cierra el día, ni turnos, ni afecta el cierre automático.
- [x] *(Con SPEC-014)* Se puede enviar varias veces al día, respetando el límite de 15 minutos.
- [x] *(Con SPEC-014)* El payload del resumen parcial va marcado como parcial, con la hora de corte y sin datos personales de clientes.
- [x] *(Con SPEC-014)* La comparación con días anteriores usa lo vendido hasta la misma hora.
- [x] *(Con SPEC-014)* Con el día cerrado, el botón de resumen parcial no aparece.
- [x] Las pruebas existentes siguen pasando.

_22/12/2026: con SPEC-014 se activaron los puntos "(Con SPEC-014)" y el escenario se reorganizó: la respuesta "ok" pasó a la rama 0 y se agregó la rama de cierre (ver SPEC-014 §10.1)._

_22/12/2026: implementada la parte de SPEC-013 (M4). Pruebas: shared 201, backend 241 (12 nuevas de automatización), frontend 57. Los puntos "(Con SPEC-014)" se activan al implementar SPEC-014; la tabla `ResumenParcial` y la configuración ya existen._

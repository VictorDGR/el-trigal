# SPEC-014 — Cierre de día + análisis IA + informe por correo

**Estado:** APROBADA (por el responsable, 22/12/2026, con la revisión C1–C9 y los agregados de C9)
**Constitución:** Enmienda 1 — E2, E5, E6, E7, E12
**Depende de:** SPEC-003 (turnos), SPEC-005 (carros y stock), SPEC-007 (reportes), SPEC-011 (reservas), SPEC-013 (outbox, cierre automático, resumen parcial)

## Decisiones del responsable sobre la revisión (22/12/2026)
- **C1:** usar la conexión de IA que ya tiene en Make (Google Gemini AI, la de su otro proyecto). D5 queda corregida.
- **C2 a C8:** de acuerdo, tal como están recomendadas.
- **C9:** de acuerdo, y además:
  - **Límite diario de resúmenes parciales:** nueva columna `ConfiguracionAutomatizacion.maxResumenesParcialesPorDia Int @default(2)`, editable en Automatización. Si se supera: **429 "Ya enviaste los 2 resúmenes parciales de hoy"**; el número sale de la configuración. Se suma al límite de 15 minutos entre resúmenes.
  - **Créditos del mes en el panel de Automatización:** una **estimación de créditos usados en el mes**, calculada con los envíos del mes y el costo estimado de cada tipo (§14), y una **alerta visible al llegar al 80 %** (800 de los 1.000 créditos del plan gratuito).

## 0. Revisión antes de implementar (Claude, 22/12/2026)
La spec quedó cortada en el título de §11: faltaban el prompt, la plantilla y el checklist. Los redacté abajo (§11–§15) como **propuesta**. Además hay estos puntos para decidir; cada uno trae lo que recomiendo.

| # | Punto | Qué pasa | Recomiendo |
|---|---|---|---|
| C1 | Proveedor de IA (D5) | D5 dice "clave exclusiva para El Trigal". En el chat del 22/12, el responsable pidió **usar el token de su otro proyecto**: en su Make ya existe una conexión de **Google Gemini AI** (la usa el escenario "Integration Gmail, Tools, Google Gemini AI, Telegram Bot"). | Usar esa conexión de Gemini (módulo de Make "Google Gemini AI"), como pidió el responsable, y corregir D5. Efecto: el consumo y los límites de la clave se comparten con el otro proyecto. |
| C2 | Tiempo de respuesta del webhook (§5) | Las fuentes no coinciden: unos 10 s ([Apify](https://help.apify.com/en/articles/11169468-troubleshooting-webhook-timeouts-when-running-actors-in-make)), 40 s ([comunidad de Make](https://community.make.com/t/webhook-speed/9440)) o un tiempo configurable de hasta 300 s ([Hookdeck](https://hookdeck.com/webhooks/make/guide-duplicates-ordering-retries-timeouts)). Google Docs, Drive y Gmail juntos pueden pasar de 40 s. | En `RESPUESTA_DIRECTA`, Make **responde apenas termina la IA y se valida el JSON** (pasos 1–2 de §10), y **después** sigue con Docs, Drive, Gmail y Sheets. El backend recibe el análisis en unos 10–30 s; el timeout de 150 s del outbox queda como margen. Si Make corta antes, el análisis queda `NO_RECIBIDO` y se usa "Reintentar análisis". |
| C3 | `CALLBACK` en local | Make está en la nube y no puede llamar a `localhost` ni a una IP privada. | En local, **siempre `RESPUESTA_DIRECTA`**. `CALLBACK` desde SPEC-016 (con HTTPS). |
| C4 | Bloqueo después del cierre (§3) | "No se pueden crear ventas, carros ni turnos con esa fecha". Con el **cierre forzado** de las 23:30 puede quedar un turno abierto, y la cajera tiene que poder cerrarlo. | Bloquear **ventas, carros y abrir turnos** de esa fecha, pero **permitir cerrar** un turno abierto. Su arqueo genera `TURNO_CERRADO` igual. Al reabrir y volver a cerrar, el consolidado ya lo incluye. |
| C5 | Conexión de Google Docs y Drive | "Victor's Google connection" se autorizó para Sheets. Docs y Drive pueden necesitar permisos adicionales. | Al armar la rama por MCP, si Make pide autorizar Docs o Drive, **me detengo y te digo qué autorizar**. |
| C6 | Correos de las nuevas auditorías | `ANALISIS_REQUIERE_REVISION` debe mandar correo (D6). `DIA_REABIERTO` no dice. | Agregar **los dos** al filtro de correos de la rama `AUDITORIA` de SPEC-013. |
| C7 | Columna "Estado del análisis" en "Cierres" | Make escribe la fila **antes** de que el backend valide, así que no conoce el estado final. | Make escribe "Generado por IA (sin validar)". El estado real (VALIDADO o REQUIERE_REVISION) se ve en el panel, y si no coincide llega el correo de C6. |
| C8 | `INFORME_EMAIL` | Ya existe un correo del dueño. | Usar el mismo correo del dueño que ya está configurado en Make (SPEC-013 §9.1). |
| C9 | Créditos por cierre | Webhook (1) + data store (2) + Gemini (1) + JSON (1) + Docs (1) + Drive ×2 (2) + Gmail (1) + Sheets (1) + respuesta (1). | **≈ 11 créditos por cierre** (≈ 330/mes) y unos 10 por resumen parcial. Se muestra el estimado en Automatización (§10). |

## 1. Objetivo
Al terminar el día (automático a las 20:00 o con un botón), el sistema calcula un **consolidado exacto** del día, lo guarda sin poder alterarlo y lo envía a Make.com, donde una IA lo **analiza y sugiere decisiones**. El dueño recibe un **informe en PDF y Word** por correo y lo ve en el panel. La IA **nunca inventa cifras**: todas las calcula el sistema y se verifican.

## 2. Decisiones
| # | Tema | Decisión |
|---|---|---|
| D1 | PDF del panel | Lo genera el backend con pdfmake, en memoria (E2), desde el consolidado y el análisis guardados. Funciona aunque Make falle. El PDF y el Word del correo los genera Make con Google Docs. |
| D2 | Reabrir un día | Crea una **nueva versión**. La anterior queda guardada como REABIERTA (nada se borra). El nuevo informe dice "Versión N (reemplaza a la anterior)". |
| D3 | Zona horaria | El "día" es de 00:00 a 23:59 en America/La_Paz, igual que SPEC-005 y SPEC-007. |
| D4 | Porcentajes y comparaciones | Los calcula el backend y van en el payload. La IA no hace cuentas. |
| D5 | Proveedor de IA | Módulo **Google Gemini AI** de Make, con la **conexión de Gemini que el responsable ya tiene** en su cuenta (la de su otro proyecto; decisión C1). La clave vive solo en esa conexión de Make, nunca en el repo ni en el chat. |
| D6 | Validación después del correo | El correo sale antes de validar. Si el backend detecta cifras que no coinciden, marca "Requiere revisión" y genera `AUDITORIA` subtipo `ANALISIS_REQUIERE_REVISION`, que envía un correo de alerta al dueño. |

## 3. Cerrar el día
- Disparadores (definidos en SPEC-013 §5): **automático** a la hora configurada (20:00 por defecto), **forzado** a las 23:30 si hay turnos abiertos, y botón **"Cerrar día ahora"**.
- Validaciones: todos los turnos de la fecha cerrados; si no, 409 con la lista de cajeros, y la opción "Cerrar igual" (forzado) solo para el admin, con confirmación.
- En una sola transacción: calcula el consolidado (§4), crea `CierreDia` (versión N, estado VIGENTE), crea el `AnalisisIA` en PENDIENTE y crea el envío `CIERRE_DIA` en el outbox (E7).
- Único por fecha: solo puede haber un cierre VIGENTE por fecha. Si el cierre automático y el botón coinciden, solo uno lo logra.
- Después del cierre: no se pueden crear ventas, carros ni turnos con esa fecha (409 "El día {fecha} está cerrado. Pide al admin que lo reabra").

## 4. Consolidado (JSON inmutable)
Se calcula con una función única `calcularConsolidado(fecha, hasta?)`, que también usa el resumen parcial (SPEC-013 §5.1) con `hasta = hora de corte`.

Contenido:
- `meta`: fecha, versión, tipo ("CIERRE" o "PARCIAL"), hasta (HH:MM o "fin del día"), forzado (sí/no), turnos abiertos al cerrar, generadoEn.
- `produccion`: por tipo de pan, carros y panes producidos.
- `ventas`: por tipo, panes pagados, vendaje, entregados y monto; total general; n.º de ventas; ventas con cliente vs. sin cliente; ticket promedio.
- `pagos`: efectivo y QR (monto y % del total).
- `sobrante`: por tipo (producido − entregado); negativo marcado.
- `anulaciones`: cantidad y monto anulado.
- `turnos`: por turno, cajero ("Cajero #ID" para la IA, E6), diferencia de arqueo.
- `clientes`: top 5 por monto como "Cliente #ID", con monto, n.º de compras hoy y n.º de días que compró en los últimos 30 (recurrencia); clientes nuevos hoy.
- `reservas`: cantidad por estado (pendiente, confirmada, entregada, rechazada, cancelada, vencida) y tasa de retiro (entregadas / confirmadas).
- `comparaciones` (calculadas por el backend):
  - vs. promedio de los 7 días anteriores (monto, panes por tipo, sobrante): valor y variación %.
  - vs. el mismo día de la semana anterior: valor y variación %.
  - Para el resumen parcial: lo vendido **hasta la misma hora** en esos días.
  - Si no hay suficientes días de historia: `null` con la nota "sin historia suficiente".
- `cifras`: **diccionario plano** de todas las cifras que la IA puede citar, con su valor ya formateado. Por ejemplo: `{"total_bs": "Bs 523,40", "panes_normal_entregados": "1.150", "var_total_vs_promedio_7d": "+18 %", ...}`. La IA solo puede usar números que estén aquí.

Privacidad (E6): nada de nombres, CI/NIT, celular, dirección ni correo de clientes; ni textos libres del personal (observaciones, motivos).

## 5. Envío y recepción del análisis
- El evento `CIERRE_DIA` (y `RESUMEN_PARCIAL`) lleva: `meta`, el consolidado y `cifras`.
- Clave de idempotencia: `cierre-{fecha}-v{N}` y `parcial-{fecha}-{HHmm}`.
- **Modo configurable** (`MAKE_ANALISIS_MODO`):
  - `RESPUESTA_DIRECTA` (local): Make responde al webhook **al final** de la rama, con el JSON del análisis. Para estos dos tipos, el timeout de la petición en el outbox es de **150 s** (los demás eventos siguen con 10 s). Verificar en la documentación de Make cuánto tiempo puede esperar una respuesta de webhook y ajustar.
  - `CALLBACK` (producción, SPEC-016): Make responde 200 enseguida y, al terminar, hace `POST /api/cierres/{fecha}/analisis` (o `/api/resumenes/{id}/analisis`) con el header `X-Trigal-Secret: <MAKE_CALLBACK_SECRET>`.
- Si el envío llega (2xx) pero sin análisis válido (timeout, JSON roto): el envío queda ENVIADO, el `AnalisisIA` queda en `NO_RECIBIDO`, y el admin ve **"Reintentar análisis"**.
- **Reintentar análisis:** vuelve a enviar con la clave `cierre-{fecha}-v{N}-analisis-{k}` y `reenviarCorreo: false` (para no duplicar el correo). Máximo 3 reintentos por cierre.

## 6. Formato obligatorio del análisis (JSON que devuelve la IA)
```json
{
  "resumen_ejecutivo": "2-4 oraciones",
  "hechos": [{ "clave": "total_bs", "texto": "Vendiste Bs 523,40 en total" }],
  "analisis": ["tendencia, comparación o anomalía, citando claves de cifras"],
  "decisiones_sugeridas": [{
    "accion": "Sacar 1 carro más de pan normal los sábados",
    "justificacion": "Vendiste +18 % vs. el promedio y el sobrante fue 0",
    "claves_usadas": ["var_total_vs_promedio_7d", "sobrante_normal"],
    "confianza": "alta | media | baja"
  }],
  "riesgos_o_alertas": ["..."]
}
```

## 7. Validación (E5)
Al recibir el análisis, el backend:
1. Verifica que el JSON tenga el formato de §6 (esquema Zod en `/shared`).
2. Verifica que cada `hechos[].clave` y cada `claves_usadas` existan en `cifras`.
3. Extrae los números de todos los textos (montos, porcentajes y cantidades) y verifica que cada uno aparezca en los valores de `cifras` (normalizando formato: "523,40", "523.40" y "Bs 523,40" valen igual). Los números de 1 dígito y los del calendario (días, horas) se ignoran.
4. Resultado:
   - Todo coincide → `VALIDADO`.
   - Algo no coincide → `REQUIERE_REVISION`, con la lista de discrepancias guardada, y evento `AUDITORIA` / `ANALISIS_REQUIERE_REVISION` (correo de alerta al dueño).
   - Formato inválido → `NO_RECIBIDO` (se puede reintentar).

## 8. Panel del admin: "Cierres"
- Lista por fecha: estado del cierre (vigente / reabierto, versión, forzado), totales y estado del análisis (pendiente, validado, requiere revisión, no recibido).
- Detalle de un cierre:
  - Cifras del consolidado en tarjetas y tablas (design system de SPEC-008).
  - Análisis con la etiqueta **"Generado por IA"**; si requiere revisión, un aviso con las cifras que no coinciden, resaltadas.
  - Botones: **Descargar PDF** (backend, pdfmake), **Reintentar análisis**, **Reabrir día** (motivo obligatorio).
- Botones **"Cerrar día ahora"** y **"Enviar resumen hasta ahora"** (SPEC-013), ahora visibles.
- Resúmenes parciales del día con su análisis ("Resumen parcial hasta las HH:MM · Generado por IA").

## 9. Reabrir un día
- Solo el admin, con motivo obligatorio. El cierre VIGENTE pasa a REABIERTO (se conserva).
- Mientras está reabierto, se pueden corregir datos de esa fecha (anular ventas, corregir carros).
- Al volver a cerrar se crea la versión N+1 con nuevo consolidado, nuevo análisis y nuevo correo marcado "Versión N+1 (reemplaza a la anterior)".
- Genera `AUDITORIA` subtipo `DIA_REABIERTO` (sin el texto del motivo, E6).

## 10. Make.com (guía para armar; Claude Code lo hace por MCP si puede)
**Reorganización del escenario "El Trigal - Eventos":** la respuesta 200 inmediata se aplica solo a los tipos que NO son `CIERRE_DIA` ni `RESUMEN_PARCIAL` (o en `CALLBACK`, a todos). Las ramas de cierre y parcial responden al final.

**Rama CIERRE_DIA / RESUMEN_PARCIAL:**
1. **IA** (módulo Google Gemini AI de Make, con la conexión de Gemini existente, C1): prompt de sistema (§11) + el payload como mensaje del usuario. Salida en JSON.
2. **Analizar JSON** de la respuesta.
3. Si `reenviarCorreo` es falso → saltar al paso 7.
4. **Google Docs → Crear documento desde plantilla** "Plantilla Informe El Trigal" (§12), reemplazando las etiquetas.
5. **Google Drive → Descargar** el documento como PDF y como Word (.docx).
6. **Gmail** a `INFORME_EMAIL` (configurado en Make): asunto "Informe del día {fecha} · El Trigal" o "Resumen parcial hasta las {hora} · El Trigal", con el resumen ejecutivo en el cuerpo y los dos adjuntos.
7. **Google Sheets** → fila en la pestaña "Cierres" (solo para CIERRE_DIA).
8. **Respuesta del webhook** (RESPUESTA_DIRECTA) con el JSON del análisis, o **HTTP POST** al callback (CALLBACK).

Estimar créditos por cierre (IA + Docs + Drive x2 + Gmail + Sheets) y mostrar el estimado en el panel de Automatización.

### 10.1 Cómo se armó (Claude Code por MCP, 22/12/2026)
- **Conexiones:** no hizo falta autorizar nada nuevo (C5). Google Docs usa la misma "Victor's Google connection" que Sheets; Gemini usa "Victor's Gemini AI connection" (la del otro proyecto, C1); Gmail, la de SPEC-013.
- **Plantilla:** "Plantilla Informe El Trigal" se creó en el Drive de la conexión de Google con un escenario temporal de un solo módulo (Google Docs → Create a Document, HTML), ejecutado una vez y **borrado**. Las etiquetas son las de §12, con un cambio: `{{titulo}}` reemplaza a `{{fecha}}`/`{{hasta}}` del encabezado ("Informe del día DD/MM/AAAA" o "Resumen parcial hasta las HH:MM"). Las listas son viñetas de la plantilla: Make las llena con `join(...; newline)`.
- **Reorganización (C2):** el filtro del secreto pasó al módulo "¿Ya llegó este evento?" y la respuesta inmediata "ok" es ahora el **primer módulo de la rama 0** del router, con el filtro "no es CIERRE_DIA ni RESUMEN_PARCIAL". Las ramas corren en orden, así que los eventos normales reciben el 200 antes de Sheets y Gmail.
- **Rama 3 (CIERRE_DIA / RESUMEN_PARCIAL):** Gemini (`gemini-3.8-flash`, prompt §11, salida `application/json`, temperatura 0,2; el mensaje del usuario es `consolidadoTexto`, el consolidado como texto JSON que agrega el backend al payload) → **respuesta del webhook con el texto de la IA** (RESPUESTA_DIRECTA) → Analizar JSON → router: (a) fila en "Cierres" solo para CIERRE_DIA en el primer envío (`reenviarCorreo`), con "Generado por IA (sin validar)" (C7); (b) si `reenviarCorreo`: documento desde la plantilla → **Google Docs → Download a Document** como PDF y como Word (en lugar de Google Drive: hace lo mismo con la conexión de Docs) → Gmail al dueño con los dos adjuntos.
- **Decisiones sugeridas en el informe:** "acción — justificación (confianza X)", hasta 6 (Make no tiene un "map" de varios campos; armarlo sin iterador ahorra 2 créditos). El panel y el PDF del backend muestran todas.
- **Correos de auditoría (C6):** el filtro incluye `ANALISIS_REQUIERE_REVISION` y `DIA_REABIERTO`, con su título y detalle (día, versión, cuántas cifras no coinciden).
- **Créditos reales del armado:** 12 por cierre (webhook, data store ×2, Gemini, respuesta, JSON, Sheets, Docs, PDF, Word, Gmail), 11 por resumen parcial (sin Sheets), 6 por reintento de análisis (sin hoja ni correo). El estimado del panel usa 12 y 11.
- **Exportación:** `make/escenario-el-trigal.json` (sin secreto, URL, correo ni ids de la hoja y la plantilla).

## 11. Prompt de sistema para la IA
_Propuesta de Claude (22/12/2026). La spec original terminaba en el título._

**Mensaje de sistema** (se configura en el módulo de Gemini; el mensaje del usuario es el payload JSON):

```
Eres el analista de la panadería El Trigal (Potosí, Bolivia). Recibes un JSON con el consolidado de UN día
(o de una parte del día si meta.tipo = "PARCIAL"). Todas las cifras ya están calculadas por el sistema.

REGLAS OBLIGATORIAS
1. NUNCA inventes, calcules ni redondees números. Solo puedes usar números que aparezcan TAL CUAL en el
   objeto "cifras". Si un dato no está en "cifras", no lo menciones.
2. Cada "hechos[].clave" y cada "claves_usadas" debe ser una clave que exista en "cifras".
3. No uses nombres de personas: los cajeros y clientes aparecen como "Cajero #N" y "Cliente #N"; úsalos así.
4. Escribe en español de Bolivia, claro y breve, para el dueño de la panadería.
5. Sugiere decisiones operativas concretas (producción de carros por tipo de pan, horarios, caja, reservas),
   cada una justificada con cifras de "cifras" y con confianza "alta", "media" o "baja".
6. Si meta.tipo = "PARCIAL": los datos son PARCIALES (el día no terminó). No concluyas sobre el total del día;
   analiza el ritmo hasta ahora, compáralo con el mismo horario de días anteriores si está en el payload y
   sugiere decisiones para lo que resta del día (por ejemplo, sacar otro carro).
7. Si una comparación es null ("sin historia suficiente"), dilo y no la uses para decidir.

RESPONDE SOLO con un JSON válido, sin texto antes ni después, con exactamente esta forma:
{"resumen_ejecutivo": "...", "hechos": [{"clave": "...", "texto": "..."}], "analisis": ["..."],
 "decisiones_sugeridas": [{"accion": "...", "justificacion": "...", "claves_usadas": ["..."], "confianza": "alta|media|baja"}],
 "riesgos_o_alertas": ["..."]}
```

## 12. Plantilla de Google Docs "Plantilla Informe El Trigal" (propuesta)
Un documento de Google Docs con estas etiquetas, que Make reemplaza:
- **Encabezado:** "El Trigal · Informe del día `{{fecha}}`" y la línea "`{{version_texto}}`" (vacía en la versión 1; si no, "Versión N (reemplaza a la anterior)"). En el resumen parcial: "Resumen parcial hasta las `{{hasta}}`".
- **Cifras del día** (tabla de 2 columnas): Total vendido `{{total_bs}}` · N.º de ventas `{{num_ventas}}` · Panes entregados `{{panes_entregados}}` · Efectivo `{{efectivo_bs}}` · QR `{{qr_bs}}` · Sobrante `{{sobrante_texto}}` · Vs. promedio 7 días `{{var_total_vs_promedio_7d}}`.
- **Resumen ejecutivo:** `{{resumen_ejecutivo}}`
- **Hechos clave:** `{{hechos_lista}}` (viñetas armadas en Make con `join`)
- **Análisis:** `{{analisis_lista}}`
- **Decisiones sugeridas:** `{{decisiones_lista}}` (acción — justificación — confianza)
- **Riesgos o alertas:** `{{riesgos_lista}}`
- **Pie:** "Generado por IA. Cifras calculadas por el sistema; el sistema verifica las que cita la IA." + "Generado el `{{generado_en}}`".

## 13. Dependencias nuevas propuestas
**Ninguna en el código.** El PDF del panel usa pdfmake (ya aprobado), y la validación usa Zod y expresiones regulares propias. En Make se agregan módulos de Google Gemini AI, JSON y Google Docs (sin costo de licencia; ver C9 y §10.1).

## 14. Límites y costos
- **Make:** ≈ 12 créditos por cierre y ≈ 11 por resumen parcial (armado real, §10.1; C9 estimaba 11 y 10), de 1.000 al mes en el plan gratuito.
- **Estimación en el panel (C9):** créditos del mes = Σ de los envíos ENVIADOS del mes × costo estimado por tipo: `TURNO_CERRADO` 5 · `DESCUADRE` 6 · `AUDITORIA` 5 (6 si manda correo: precio, anulación, cierre forzado, análisis a revisar, día reabierto) · `PRUEBA` 4 · `CIERRE_DIA` 12 · `RESUMEN_PARCIAL` 11. Se muestra "≈ N de 1.000 créditos este mes" con una barra; **al llegar al 80 % (800)** aparece una alerta visible (`Aviso` de tipo aviso) en Automatización y un punto en el menú. Es una **estimación**: el número exacto está en Make.
- **Con los límites de resúmenes** (2 por día, cada 15 min como mínimo), el peor caso del mes es ≈ 360 (cierres) + 660 (parciales) + los eventos de SPEC-013. La alerta del 80 % avisa antes de llegar al tope.
- **Gemini:** lo consume la clave del otro proyecto del responsable (C1). Una llamada por cierre, con un payload de unos pocos KB.
- **Google Docs y Drive:** gratis; cada informe crea un documento en el Drive de la cuenta conectada.

## 15. Checklist de verificación
- [x] Migración versionada: `CierreDia` (versiones, VIGENTE/REABIERTO), `AnalisisIA` (PENDIENTE/VALIDADO/REQUIERE_REVISION/NO_RECIBIDO) y `ResumenParcial` conectada; solo agrega (E12).
- [x] `calcularConsolidado(fecha, hasta?)` exacto (pruebas con datos conocidos), con `cifras` planas y sin datos personales ni textos libres (E6).
- [x] Cierre automático a la hora configurada solo con todos los turnos cerrados; si no, reintenta y a las 23:30 cierra forzado con AUDITORIA `CIERRE_FORZADO`.
- [x] "Cerrar día ahora" funciona; nunca hay dos cierres VIGENTES por fecha (incluso con dos pedidos a la vez).
- [x] Si la PC estuvo apagada a la hora de cierre, el cierre pendiente se hace al arrancar.
- [x] Después del cierre no se pueden crear ventas, carros ni abrir turnos de esa fecha; sí cerrar un turno abierto (C4).
- [x] El análisis se recibe en `RESPUESTA_DIRECTA`, se valida (formato, claves y números) y queda VALIDADO o REQUIERE_REVISION con sus discrepancias; si no llega, NO_RECIBIDO y "Reintentar análisis" (máximo 3, sin duplicar el correo).
- [x] REQUIERE_REVISION genera AUDITORIA `ANALISIS_REQUIERE_REVISION` con correo de alerta.
- [ ] El dueño recibe el correo con PDF y Word; la fila de "Cierres" se escribe en la hoja. *(Armado en Make, §10.1; falta la prueba real: un "Cerrar día ahora".)*
- [x] Panel "Cierres": lista, detalle con "Generado por IA", discrepancias resaltadas, PDF del backend, reintentar y reabrir con motivo (genera versión N+1 y AUDITORIA `DIA_REABIERTO` sin el motivo).
- [x] Resumen parcial: hasta `maxResumenesParcialesPorDia` (2) por día y cada 15 min como mínimo (429 con el mensaje de cada caso), comparación "hasta la misma hora", sin cerrar nada; el botón no aparece con el día cerrado.
- [x] Automatización muestra la estimación de créditos del mes y la alerta al 80 % (800 de 1.000).
- [x] El análisis usa la conexión de Gemini que ya existe en Make (C1); ninguna clave en el repositorio.
- [ ] Pantallas con el design system (SPEC-008) y el proceso visual de CLAUDE.md. *(Espera la revisión visual del responsable.)*
- [x] `npm test` pasa en los tres paquetes (shared 207, backend 254, frontend 57).


## Pendiente (22/12/2026)
- La IA sigue usando la conexión **"Victor's Gemini AI connection"** (la del otro proyecto del responsable, decisión C1). **Pendiente:** crear una conexión propia **"El Trigal - IA"** (clave de Gemini exclusiva para El Trigal, en https://aistudio.google.com/apikey) y seleccionarla en el módulo "IA: análisis del día (Gemini)" del escenario.

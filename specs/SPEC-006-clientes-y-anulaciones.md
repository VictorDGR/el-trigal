# SPEC-006 — Clientes y solicitudes de anulación

**Estado:** APROBADA
**Depende de:** SPEC-004

## Parte A — Clientes
Datos: **nombre** (obligatorio), celular, CI/NIT, dirección de la tienda (opcionales).

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/api/clientes?q=` | CAJERO, ADMIN | busca por nombre, celular o CI/NIT (máx. 20 resultados) |
| POST | `/api/clientes` | CAJERO, ADMIN | crea |
| PATCH | `/api/clientes/:id` | ADMIN | edita |
| GET | `/api/clientes/:id/historial` | ADMIN | ventas del cliente con totales |

- Aviso (no bloqueo) si ya existe un cliente con el mismo celular o CI/NIT: "Ya existe un cliente con ese celular: Doña Rosa. ¿Usar ese?"
- Pantallas: `/caja/clientes` (registrar y buscar) y el formulario embebido en la venta.
- **Fuera de alcance:** puntos y fidelización.

## Parte B — Anulaciones
- El cajero, desde "Ventas de mi turno", toca una venta → "Solicitar anulación" → motivo obligatorio.
- Solo puede haber una solicitud PENDIENTE por venta.
- El admin ve las solicitudes pendientes (con contador en el menú) y puede **Aprobar** o **Rechazar** con comentario opcional.
- El admin también puede anular directamente cualquier venta, indicando un motivo (queda registrado como solicitud aprobada por él mismo).
- Al aprobar: `Venta.estado = ANULADA`. Deja de contar en totales, efectivo/QR y stock. Nunca se borra.

| Método | Ruta | Rol |
|---|---|---|
| POST | `/api/ventas/:id/solicitar-anulacion` | CAJERO |
| GET | `/api/anulaciones?estado=` | ADMIN |
| POST | `/api/anulaciones/:id/aprobar` | ADMIN |
| POST | `/api/anulaciones/:id/rechazar` | ADMIN |
| POST | `/api/ventas/:id/anular` | ADMIN |

## Aclaraciones (aprobadas por el responsable)
### Clientes
- **Búsqueda:** `q` busca sin distinguir mayúsculas en nombre, celular o CI/NIT (contiene). Sin `q`: los 20 más recientes. Orden por nombre. En pantalla, la búsqueda espera a que se deje de escribir (~250 ms).
- **Duplicados:** si al crear ya existe un cliente con el mismo celular o CI/NIT, `POST /api/clientes` responde `409` con el mensaje `"Ya existe un cliente con ese celular: Doña Rosa. ¿Usar ese?"` (o "con ese CI/NIT") y los datos del cliente existente. La pantalla ofrece **"Usar ese"** o **"Crear igual"**; "Crear igual" reenvía con `forzar: true`. No es un bloqueo.
- **Venta:** el paso 5 de SPEC-004 se conecta aquí: buscador, "Sin cliente" (por defecto) y "+ Nuevo cliente" sin salir de la venta.
- **Admin → "Clientes"** (pantalla agregada con aprobación del responsable): buscar, editar datos y ver el historial (ventas con totales: cantidad de ventas válidas, total cobrado y panes entregados; las anuladas se muestran marcadas y no suman).

### Anulaciones
- **Cajero:** pantalla `/caja/ventas` ("Ventas de mi turno") con `GET /api/ventas/turno-actual`. Solo puede solicitar anulación de **sus propias** ventas VÁLIDAS. Cada venta muestra si tiene una solicitud pendiente o rechazada.
- **Validaciones:** motivo obligatorio (3 a 300 caracteres). Venta ya anulada → `409 "La venta ya está anulada"`. Ya hay una PENDIENTE → `409 "Ya hay una solicitud pendiente para esta venta"`. Solicitud ya resuelta → `409 "La solicitud ya fue resuelta"`.
- **Anulación directa del admin:** crea una solicitud APROBADA con `solicitadaPor = resueltaPor = admin`. Si había una solicitud PENDIENTE de esa venta, se aprueba esa misma (queda registrado el cajero que la pidió y el admin que la aprobó).
- Todo en una transacción. La venta nunca se borra; el turno cerrado no se recalcula (SPEC-003).
- **Admin → "Anulaciones"** con contador de pendientes en el menú: pestañas "Pendientes" (aprobar/rechazar con comentario opcional), "Historial" (aprobadas y rechazadas, con quién solicitó, quién resolvió y cuándo) y **"Anular una venta"** (agregada con aprobación del responsable): ventas de una fecha con botón "Anular" y motivo.
- Para esa pestaña se agrega `GET /api/ventas?fecha=YYYY-MM-DD` (ADMIN): ventas de esa fecha de negocio con cajero, cliente, detalle, total y estado. Los filtros completos son de SPEC-007.

## Checklist de verificación
- [x] El cajero no puede anular directamente (403).
- [x] Una venta anulada desaparece de los totales y del stock, pero sigue visible marcada "ANULADA".
- [x] Queda registrado quién solicitó, quién aprobó y cuándo.
- [x] La búsqueda de clientes responde rápido desde el celular.

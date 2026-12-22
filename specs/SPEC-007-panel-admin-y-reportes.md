# SPEC-007 — Panel del administrador y reportes

**Estado:** APROBADA
**Depende de:** SPEC-001 a SPEC-006

## 1. Configuración de panes (`/admin/panes`)
Editar por tipo: precio, % de vendaje, umbral de vendaje y panes por lata.
- Confirmación antes de guardar: "El nuevo precio aplica desde ahora. Las ventas anteriores no cambian."
- `PATCH /api/tipos-pan/:id` (ADMIN).

## 2. Inicio del admin (`/admin`)
Selector de fecha (por defecto hoy) con tarjetas:
- Total vendido · Efectivo · QR · Número de ventas
- Stock por tipo (producido / entregado / queda)
- Solicitudes de anulación pendientes
- Turnos del día con su diferencia de arqueo

## 3. Ventas (`/admin/ventas`)
Tabla con filtros combinables: **rango de fechas, tipo de pan, método de pago, cliente, cajero y estado (válida/anulada)**.
Columnas: fecha/hora, cajero, cliente (o "Sin cliente"), detalle (ej. "Normal 100+15"), método, total y estado.
Pie con totales del filtro: total, efectivo, QR, panes pagados, panes de vendaje.

## 4. Clientes (`/admin/clientes`)
Lista con número de compras, total comprado y última visita (según el rango elegido). Al tocar uno se ve su historial.

## 5. Reportes (`/admin/reportes`)
Todos con filtro de rango de fechas (y los filtros de §3 donde apliquen). Cada uno se descarga en **PDF y Excel**.

| Reporte | Contenido |
|---|---|
| Ventas por día | Por fecha: total, efectivo, QR, n.º de ventas |
| Ventas por tipo de pan | Panes pagados, panes de vendaje, panes entregados y monto, por tipo |
| Por método de pago | Totales EFECTIVO vs QR, y detalle de quién pagó |
| Por cliente | Ranking de clientes por monto y frecuencia |
| Por cajero / turnos | Turnos, ventas y diferencias de arqueo |
| Producción y sobrante | Por día y tipo: carros, producido, entregado y sobrante |
| Anulaciones | Ventas anuladas, motivo, solicitante y aprobador |

| Método | Ruta |
|---|---|
| GET | `/api/reportes/:tipo?desde=&hasta=&...filtros` → JSON para pantalla |
| GET | `/api/reportes/:tipo/excel?...` → `.xlsx` |
| GET | `/api/reportes/:tipo/pdf?...` → `.pdf` |

- Encabezado de PDF/Excel: "Panadería El Trigal", nombre del reporte, rango y fecha de generación.
- Montos en Bs con 2 decimales. Las ventas anuladas se excluyen salvo en el reporte de anulaciones.

## Aclaraciones
- **Filtro por tipo de pan** (aprobado por el responsable): con un tipo elegido, cada venta aporta **solo la parte de ese tipo** (sus líneas, panes y monto). Ej.: una venta "Ambos" Normal Bs 80 + Hamburguesa Bs 45 con filtro "Normal" cuenta Bs 80. Sin filtro de tipo se cuenta la venta completa. Así Efectivo + QR = Total siempre.
- **Rango de fechas:** `desde`/`hasta` en `YYYY-MM-DD` (fecha de negocio, America/La_Paz), inclusive; por defecto hoy; máximo 366 días.
- **Filtros (§3):** `tipoPanId`, `metodoPago` (EFECTIVO|QR), `clienteId`, `cajeroId`, `estado` (VALIDA|ANULADA). La tabla de ventas usa `GET /api/ventas` con estos filtros (amplía el `?fecha=` de SPEC-006, que sigue funcionando). En los reportes el filtro `estado` no aplica: se excluyen las anuladas, salvo en "Anulaciones".
- **Reportes (`:tipo`):** `ventas-por-dia`, `ventas-por-tipo`, `por-metodo-pago`, `por-cliente`, `por-cajero`, `produccion`, `anulaciones`. El backend arma **un solo resultado** (secciones con columnas, filas y totales) y la pantalla, el PDF y el Excel se generan de ese mismo resultado, para que los totales coincidan siempre.
  - "Por cliente": solo ventas con cliente; ranking por monto (desempata frecuencia).
  - "Por cajero / turnos": turnos abiertos en el rango (con su arqueo) y ventas por cajero.
  - "Producción y sobrante": por día y tipo; carros, producido, entregado (ventas válidas) y sobrante. Aplica el filtro de tipo.
  - "Anulaciones": ventas anuladas cuya fecha de venta está en el rango, con motivo, solicitante, aprobador y fecha de aprobación.
- **Excel:** una hoja por sección; montos como número con formato `Bs #,##0.00` (se convierte de centavos solo al escribir el archivo) para que se puedan sumar en Excel y Google Sheets.
- **PDF:** generado con `pdfmake` y la fuente Roboto incluida en el paquete (sin descargar nada de internet).
- **Descargas:** el frontend las pide con el token y guarda el archivo (`el-trigal_<reporte>_<desde>_<hasta>.xlsx|pdf`).
- **Inicio del admin:** usa `GET /api/admin/resumen?fecha=` (ADMIN) con totales del día, stock, pendientes y turnos.
- **Clientes (§4):** `GET /api/clientes` acepta `desde`/`hasta`; con rango, cada cliente trae `compras`, `totalCentavos` y `ultimaVisita` de ventas válidas en ese rango. La pantalla ordena por total.
- **Panes (§1):** `PATCH /api/tipos-pan/:id` con `precioCentavos`, `vendajePorcentaje`, `umbralVendajeCentavos`, `panesPorLata` (uno o más). En pantalla el precio y el umbral se escriben en Bs.
- **Menú del admin:** en celular se desliza de lado (no ocupa varias filas).

## Checklist de verificación
- [x] Los totales en pantalla, PDF y Excel coinciden para el mismo filtro.
- [x] Efectivo + QR = Total en todos los reportes.
- [x] Cambiar el precio no altera los reportes de días anteriores.
- [x] Los filtros combinados funcionan (ej. solo QR del cliente X en noviembre).
- [ ] El Excel abre bien en Excel y en Google Sheets.

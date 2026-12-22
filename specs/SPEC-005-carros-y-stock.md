# SPEC-005 — Registro de carros y stock diario

**Estado:** APROBADA
**Depende de:** SPEC-004

## Objetivo
El cajero registra cada carro que sale del horno; el sistema calcula el stock del día (solo informativo).

## Registro de carro (`/caja/carros`)
- **Fecha:** por defecto hoy; se puede elegir otra (para corregir olvidos).
- **Tipo de pan:** Normal | Hamburguesa.
- **Panes por lata:** precargado desde el tipo (20 normal, 18 hamburguesa); editable (ej. hamburguesa a veces 20).
- **Latas completas:** número.
- **Última lata incompleta:** opcional, panes sueltos (ej. 10).
- Vista previa: "Carro N.º 3 · 7 latas × 20 + 10 = **150 panes**".
- **Número de carro:** lo asigna el sistema = siguiente número para esa fecha (orden de registro). Se muestra antes de guardar.
- Lista de carros del día debajo del formulario.
- Validaciones: `panesUltimaLata < panesPorLata`, total > 0.

## Stock del día
`stock(tipo, fecha) = Σ totalPanes de carros − Σ panesEntregados de líneas de ventas VÁLIDAS`.
- Se muestra en `/caja` como tarjeta por tipo: Producido · Entregado (pagados + vendaje) · Queda.
- Si es negativo se muestra en rojo con la etiqueta "Revisar", pero **no bloquea** ventas.
- Se reinicia cada día (no se arrastra el sobrante).

## Backend (módulo `carros`)
| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| POST | `/api/carros` | CAJERO, ADMIN | `{ fecha, tipoPanId, latasCompletas, panesPorLata, panesUltimaLata }` |
| GET | `/api/carros?fecha=` | CAJERO, ADMIN | carros de una fecha |
| GET | `/api/stock?fecha=` | CAJERO, ADMIN | stock por tipo |
| PATCH | `/api/carros/:id` | ADMIN | corrección |
| DELETE | `/api/carros/:id` | ADMIN | elimina un registro erróneo (los números de carro no se renumeran) |

El número del día se asigna dentro de una transacción para evitar duplicados si dos personas registran a la vez.

### Aclaraciones
- **Pantalla del admin "Carros"** (agregada con aprobación del responsable): elegir fecha, ver los carros con su número y el stock del día, corregir un carro (tipo, panes por lata, latas completas, última lata) y eliminar uno erróneo con confirmación.
- **Número del carro:** siguiente = mayor número de esa fecha + 1. Al eliminar, los demás conservan su número (no se renumeran). Se usa un candado por fecha dentro de la transacción, además de `@@unique([fechaNegocio, numeroDelDia])`.
- **`totalPanes`** lo calcula siempre el backend: `latasCompletas × panesPorLata + panesUltimaLata`. Validaciones: `latasCompletas ≥ 0`, `1 ≤ panesPorLata ≤ 200`, `0 ≤ panesUltimaLata < panesPorLata`, total > 0. Errores en español.
- **Fecha:** `YYYY-MM-DD` en America/La_Paz; no se aceptan fechas futuras (`400 "No puedes registrar carros de una fecha futura"`). Sin `fecha` en GET se usa hoy.
- **Stock:** una tarjeta por cada tipo de pan activo (y por cualquier tipo con carros o ventas ese día). Se muestra en "Abrir caja" (`/caja`), en la pantalla de carros y en el Inicio del admin. **No** se muestra en la pantalla de venta (`/caja/vender`) para no saturarla (cambio pedido por el responsable). "Entregado" usa `fechaNegocio` de las ventas VÁLIDAS.
- **Acceso:** `/caja/carros` no exige caja abierta (registrar producción no es vender).

## Checklist de verificación
- [x] 600 panes en carros y una venta de 500 + 75 vendaje → stock 25.
- [x] Una venta anulada devuelve sus panes al stock del día.
- [x] La numeración es 1, 2, 3… por fecha, sin duplicados.
- [x] Carro con última lata incompleta suma bien.
- [x] El stock de ayer no afecta el de hoy.

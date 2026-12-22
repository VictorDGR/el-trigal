# SPEC-004 — Venta y cobro (función principal del cajero)

**Estado:** APROBADA
**Depende de:** SPEC-001, SPEC-003

## Objetivo
El cajero registra una venta en pocos toques y ve en vivo cuántos panes entregar y cuánto cobrar.

## Flujo en pantalla (`/caja/vender`)
1. **Tipo de pan:** `Normal` | `Hamburguesa` | `Ambos`.
2. **Modo:** `Por cantidad` | `Por Bs`.
   - Con `Ambos`, el modo es **por cantidad** y aparecen dos campos: panes normales y panes hamburguesa.
3. **Valor:** teclado numérico grande. Atajos rápidos: Normal → 50, 100, 200; Hamburguesa → 100, 150, 200; Bs → 5, 10, 20, 50.
4. **Ayuda en vivo** (usa `calcularVenta` de `/shared`), con letra grande:
   - "Entregar: **115 panes** (100 + 15 de vendaje)"
   - "Cobrar: **Bs 80,00**"
   - En `Ambos`, un renglón por tipo y el total al final.
5. **Cliente (opcional):** buscador por nombre/celular/CI, botón "Sin cliente" (por defecto) y botón "+ Nuevo cliente" (abre el formulario de SPEC-006 sin salir de la venta).
6. **Pago:** `Efectivo` | `QR`.
   - En efectivo, campo opcional "Recibido" que muestra el cambio (solo en pantalla, no se guarda).
7. **Confirmar** → mensaje "Venta registrada" y vuelve al paso 1.

## Backend (módulo `ventas`)
| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| POST | `/api/ventas/previsualizar` | CAJERO | mismo cuerpo que crear; devuelve el cálculo sin guardar |
| POST | `/api/ventas` | CAJERO | crea la venta |
| GET | `/api/ventas/turno-actual` | CAJERO | ventas del turno abierto |

Cuerpo de `POST /api/ventas`:
```json
{
  "lineas": [ { "tipoPanId": 1, "modo": "CANTIDAD", "valor": 100 } ],
  "clienteId": null,
  "metodoPago": "EFECTIVO"
}
```
- El backend **recalcula** con `calcularVenta` usando los precios vigentes y guarda los snapshots. Ignora cualquier monto enviado.
- `fechaNegocio` = hoy en America/La_Paz. `turnoId` = turno abierto del cajero.
- Máximo una línea por tipo de pan en una misma venta.
- Todo en una transacción.

Errores: `400 "Monto insuficiente para 1 pan"`, `400 "Ingresa una cantidad válida"`, `409 "Abre la caja antes de vender"`, `404 "Cliente no encontrado"`.

### Aclaraciones (aprobadas por el responsable)
- **Tipos de pan:** se agrega `GET /api/tipos-pan` (CAJERO, ADMIN), solo lectura: tipos activos con `id, nombre, precioCentavos, vendajePorcentaje, umbralVendajeCentavos, panesPorLata`. La pantalla de venta lo usa para la ayuda en vivo.
- **Cliente:** por ahora la venta es siempre **"Sin cliente"** en pantalla. El backend ya acepta `clienteId` (o `null`) y responde `404 "Cliente no encontrado"` si no existe. El buscador y "+ Nuevo cliente" se conectan al implementar SPEC-006.
- **Modo "Por Bs":** el teclado escribe **bolivianos enteros** (5, 10, 20…). Se envía `valor` en centavos (`10 Bs → 1000`).
- **Turno:** la venta usa el método `exigirTurnoAbierto` de SPEC-003; sin turno responde `409 "Abre la caja antes de vender"`. El turno se verifica dentro de la misma transacción que guarda la venta, con el mismo candado por cajero que el cierre de caja, para que una venta no quede fuera del arqueo.
- **Validaciones:** al menos 1 línea; `tipoPanId` debe existir y estar activo (si no: `400 "Tipo de pan no disponible"`); máximo una línea por tipo (si se repite: `400 "Cada tipo de pan puede ir una sola vez"`).
- **Pantallas:** `/caja` sin turno muestra "Abrir caja"; con turno lleva a `/caja/vender`. El botón "Cerrar caja" está en la barra de `/caja/vender`.
- **Ayuda en vivo (paso 4):** se muestra **una sola vez**, junto al botón "Cobrar" (barra fija abajo en celular, al pie de la columna derecha en PC): "Entregar: 115 panes (100 + 15 de vendaje)" y el botón "✓ Cobrar Bs 80,00". En "Ambos", un renglón por tipo encima del total. Se quitó el recuadro duplicado que quedaba debajo del teclado (cambio pedido por el responsable para no saturar la pantalla).

## Checklist de verificación
- [x] Los 10 casos de SPEC-001 dan el mismo resultado en pantalla y en BD.
- [x] Cambiar el precio (admin) no altera ventas ya guardadas.
- [x] Una venta "Ambos" guarda 2 líneas y el total correcto.
- [x] Una venta se completa en ≤ 5 toques en el caso típico (Normal, 100, Sin cliente, Efectivo, Confirmar).
- [x] La pantalla funciona en un celular de 360 px de ancho.

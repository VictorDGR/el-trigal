# SPEC-003 — Turnos de caja (apertura y arqueo)

**Estado:** APROBADA
**Depende de:** SPEC-002

## Objetivo
El cajero abre turno con efectivo inicial y lo cierra con arqueo. Sin turno abierto no se puede vender.

## Reglas
- Un cajero tiene como máximo **un** turno ABIERTO.
- `efectivo_esperado = efectivo_inicial + Σ ventas VÁLIDAS en EFECTIVO del turno`.
- `diferencia = efectivo_contado − efectivo_esperado` (positiva = sobra, negativa = falta).
- Si una venta del turno se anula después del cierre, el turno cerrado **no se recalcula**; el reporte muestra la anulación aparte.

## Backend (módulo `turnos`)
| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/api/turnos/actual` | CAJERO | turno abierto o `null` |
| POST | `/api/turnos/abrir` | CAJERO | `{ efectivoInicialCentavos }` |
| GET | `/api/turnos/actual/resumen` | CAJERO | ventas, total efectivo, total QR y efectivo esperado |
| POST | `/api/turnos/cerrar` | CAJERO | `{ efectivoContadoCentavos, observacion? }` → devuelve diferencia |
| GET | `/api/turnos` | ADMIN | lista con filtros por fecha y cajero |

Errores: `409 "Ya tienes un turno abierto"`, `409 "No tienes un turno abierto"`.

### Aclaraciones (aprobadas por el responsable)
- **Filtro de `GET /api/turnos`:** `?desde=YYYY-MM-DD&hasta=YYYY-MM-DD` (opcionales, inclusive) por la fecha de **apertura** del turno en `America/La_Paz`, y `?cajeroId=`. Sin filtros: todos, los más recientes primero. Cada turno incluye el nombre del cajero.
- **Montos:** `efectivoInicialCentavos` y `efectivoContadoCentavos` son enteros ≥ 0. En el frontend se escriben en bolivianos (ej. `150` o `150,50`) y se convierten a centavos sin usar decimales.
- **Un solo turno abierto:** se verifica dentro de una transacción para que dos toques seguidos en "Abrir caja" no creen dos turnos (sin cambios de esquema).
- **"No se puede vender sin turno":** el módulo `turnos` expone un método que exige turno abierto y responde `409 "No tienes un turno abierto"`. SPEC-004 lo usa al registrar ventas. En esta spec se prueba ese método.
- **Resumen:** `ventas` = cantidad de ventas VÁLIDAS del turno; `totalEfectivoCentavos` y `totalQrCentavos` = suma de ventas VÁLIDAS por método; `efectivoEsperadoCentavos` según la regla de arriba.

## Frontend
- Al entrar a `/caja` sin turno: pantalla "Abrir caja" con campo de efectivo inicial.
- Botón "Cerrar caja": muestra el resumen (efectivo, QR, esperado), pide el efectivo contado y muestra la diferencia en dorado/café (sobra o exacto) o rojo (falta) antes de confirmar (colores del negocio, cambio pedido por el responsable).
- Tras cerrar: muestra el resultado del arqueo y vuelve a la pantalla "Abrir caja".
- **Admin → "Turnos"** (agregada con aprobación del responsable): lista de turnos con cajero, apertura, cierre, estado, efectivo inicial, esperado, contado y diferencia (dorado/café si sobra o es exacta, rojo si falta), con filtros desde/hasta y cajero. Usa `GET /api/turnos`.

## Checklist de verificación
- [x] No se puede vender sin turno abierto (backend lo rechaza).
- [x] El arqueo calcula bien la diferencia (pruebas con sobrante, faltante y exacto).
- [x] Las ventas QR no suman al efectivo esperado.
- [x] El admin ve todos los turnos con su diferencia.

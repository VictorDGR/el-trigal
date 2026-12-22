import { describe, expect, it } from 'vitest';
import { EditarTipoPanSchema, FiltroVentasSchema, recortarATipo, totalizarVentas } from './reportes';
import type { VentaApi } from './ventas';

const linea = (tipoPanId: number, montoCentavos: number, pagados: number, vendaje = 0) => ({
  tipoPanId,
  tipoPanNombre: tipoPanId === 1 ? 'Pan normal' : 'Pan hamburguesa',
  modo: 'CANTIDAD' as const,
  valorIngresado: pagados,
  precioCentavosSnapshot: 80,
  vendajePorcentajeSnapshot: 15,
  umbralVendajeSnapshot: 1000,
  panesPagados: pagados,
  panesVendaje: vendaje,
  panesEntregados: pagados + vendaje,
  montoCentavos,
});
const venta = (metodoPago: 'EFECTIVO' | 'QR', lineas: ReturnType<typeof linea>[]): VentaApi => ({
  id: 1, turnoId: 1, cajeroId: 1, cajeroNombre: 'Cajero 1', clienteId: null, clienteNombre: null,
  fechaNegocio: '2026-12-19', creadaEn: '2026-12-19T12:00:00Z', metodoPago, estadoPago: 'REGISTRADO_MANUAL',
  estado: 'VALIDA', anulacion: null, lineas,
  totalCentavos: lineas.reduce((s, l) => s + l.montoCentavos, 0),
  totalPanesEntregados: lineas.reduce((s, l) => s + l.panesEntregados, 0),
});

describe('filtro por tipo: solo la parte de ese tipo', () => {
  const ambos = venta('EFECTIVO', [linea(1, 8000, 100, 15), linea(2, 4500, 50)]);
  it('sin filtro: venta completa (Bs 125)', () => expect(recortarATipo(ambos)?.totalCentavos).toBe(12500));
  it('filtro Normal: Bs 80 y 115 panes', () => {
    expect(recortarATipo(ambos, 1)).toMatchObject({ totalCentavos: 8000, totalPanesEntregados: 115 });
  });
  it('venta sin ese tipo → null', () => expect(recortarATipo(venta('QR', [linea(2, 900, 10)]), 1)).toBeNull());
});

describe('totalizarVentas: efectivo + QR = total', () => {
  it('suma montos y panes', () => {
    const t = totalizarVentas([venta('EFECTIVO', [linea(1, 8000, 100, 15)]), venta('QR', [linea(2, 4500, 50)])]);
    expect(t).toEqual({ ventas: 2, totalCentavos: 12500, efectivoCentavos: 8000, qrCentavos: 4500, panesPagados: 150, panesVendaje: 15, panesEntregados: 165 });
    expect(t.efectivoCentavos + t.qrCentavos).toBe(t.totalCentavos);
  });
});

describe('FiltroVentasSchema', () => {
  it('fecha es atajo de desde = hasta', () => {
    expect(FiltroVentasSchema.parse({ fecha: '2026-12-19' })).toMatchObject({ desde: '2026-12-19', hasta: '2026-12-19' });
  });
  it('convierte ids y valida enums', () => {
    expect(FiltroVentasSchema.parse({ tipoPanId: '1', clienteId: '7', metodoPago: 'QR' })).toMatchObject({ tipoPanId: 1, clienteId: 7, metodoPago: 'QR' });
    expect(FiltroVentasSchema.safeParse({ metodoPago: 'TARJETA' }).success).toBe(false);
  });
  it('rango máximo 366 días y desde ≤ hasta', () => {
    expect(FiltroVentasSchema.safeParse({ desde: '2026-01-01', hasta: '2027-01-01' }).success).toBe(true);
    expect(FiltroVentasSchema.safeParse({ desde: '2026-01-01', hasta: '2027-01-02' }).error?.issues[0]?.message).toBe('El rango no puede ser mayor a 366 días');
    expect(FiltroVentasSchema.safeParse({ desde: '2026-12-20', hasta: '2026-12-19' }).success).toBe(false);
  });
});

describe('EditarTipoPanSchema', () => {
  it('acepta un cambio y rechaza vacío o inválido', () => {
    expect(EditarTipoPanSchema.safeParse({ precioCentavos: 100 }).success).toBe(true);
    expect(EditarTipoPanSchema.safeParse({}).success).toBe(false);
    expect(EditarTipoPanSchema.safeParse({ vendajePorcentaje: 120 }).success).toBe(false);
  });
});

import { formatearCelda } from './reportes';
describe('formatearCelda', () => {
  it.each([
    [12500, 'dinero', 'Bs 125,00'],
    [1234, 'entero', '1.234'],
    ['2026-12-19', 'fecha', '19/12/2026'],
    ['2026-12-19T12:05:00Z', 'fechaHora', '19/12/2026 08:05'],
    [null, 'texto', '—'],
  ] as const)('%s (%s) → %s', (v, t, texto) => expect(formatearCelda(v, t)).toBe(texto));
});

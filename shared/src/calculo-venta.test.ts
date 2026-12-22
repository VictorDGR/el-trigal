import { describe, expect, it } from 'vitest';
import {
  calcularLinea,
  calcularVenta,
  ErrorMontoInsuficiente,
  ErrorValorInvalido,
  type ModoVenta,
} from './calculo-venta';

const NORMAL = { precioCentavos: 80, vendajePorcentaje: 15, umbralVendajeCentavos: 1000 };
const HAMBURGUESA = { precioCentavos: 90, vendajePorcentaje: 0, umbralVendajeCentavos: 0 };

describe('calcularLinea — casos obligatorios SPEC-001', () => {
  const casos: Array<[number, typeof NORMAL, ModoVenta, number, number, number, number, number]> = [
    // #, tipo, modo, valor, pagados, vendaje, entregados, cobro
    [1, NORMAL, 'CANTIDAD', 100, 100, 15, 115, 8000],
    [2, NORMAL, 'CANTIDAD', 10, 10, 0, 10, 800],
    [3, NORMAL, 'CANTIDAD', 13, 13, 1, 14, 1040],
    [4, NORMAL, 'BOLIVIANOS', 1000, 12, 1, 13, 1000],
    [5, NORMAL, 'BOLIVIANOS', 900, 11, 0, 11, 900],
    [6, HAMBURGUESA, 'CANTIDAD', 100, 100, 0, 100, 9000],
    [7, HAMBURGUESA, 'CANTIDAD', 150, 150, 0, 150, 13500],
    [8, HAMBURGUESA, 'BOLIVIANOS', 1000, 11, 0, 11, 1000],
  ];

  it.each(casos)('caso %i', (_n, tipo, modo, valor, pagados, vendaje, entregados, cobro) => {
    expect(calcularLinea(tipo, modo, valor)).toEqual({
      panesPagados: pagados,
      panesVendaje: vendaje,
      panesEntregados: entregados,
      montoCentavos: cobro,
    });
  });

  it('caso 9: Normal BOLIVIANOS 50 → ErrorMontoInsuficiente', () => {
    expect(() => calcularLinea(NORMAL, 'BOLIVIANOS', 50)).toThrow(ErrorMontoInsuficiente);
    expect(() => calcularLinea(NORMAL, 'BOLIVIANOS', 50)).toThrow('Monto insuficiente');
  });

  it('caso 10: Ambos — Normal CANT 100 + Hamburguesa CANT 50 → 165 panes, 12500', () => {
    const r = calcularVenta([
      { tipo: NORMAL, modo: 'CANTIDAD', valor: 100 },
      { tipo: HAMBURGUESA, modo: 'CANTIDAD', valor: 50 },
    ]);
    expect(r.totalPanesEntregados).toBe(165);
    expect(r.totalCentavos).toBe(12500);
    expect(r.lineas).toHaveLength(2);
  });
});

describe('calcularLinea — validaciones', () => {
  it.each([0, -5, 1.5, Number.NaN])('valor %s → ErrorValorInvalido', (valor) => {
    expect(() => calcularLinea(NORMAL, 'CANTIDAD', valor)).toThrow(ErrorValorInvalido);
    expect(() => calcularLinea(NORMAL, 'BOLIVIANOS', valor)).toThrow(ErrorValorInvalido);
  });

  it('el vendaje se aplica con monto igual al umbral y no por debajo', () => {
    const tipo = { precioCentavos: 80, vendajePorcentaje: 15, umbralVendajeCentavos: 800 };
    expect(calcularLinea(tipo, 'CANTIDAD', 10).panesVendaje).toBe(1); // 800 = umbral, floor(1,5)
    expect(calcularLinea(tipo, 'CANTIDAD', 9).panesVendaje).toBe(0); // 720 < umbral
  });
});

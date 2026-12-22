import { describe, expect, it } from 'vitest';
import { CrearVentaSchema, textoEntrega } from './ventas';

const linea = (tipoPanId: number, valor = 100) => ({ tipoPanId, modo: 'CANTIDAD' as const, valor });

describe('CrearVentaSchema', () => {
  it('acepta una venta normal; clienteId ausente queda null', () => {
    expect(CrearVentaSchema.parse({ lineas: [linea(1)], metodoPago: 'EFECTIVO' })).toEqual({
      lineas: [linea(1)],
      clienteId: null,
      metodoPago: 'EFECTIVO',
    });
  });
  it('acepta "Ambos" (dos tipos distintos)', () => {
    expect(CrearVentaSchema.safeParse({ lineas: [linea(1), linea(2, 50)], clienteId: 3, metodoPago: 'QR' }).success).toBe(true);
  });
  it('rechaza el mismo tipo dos veces', () => {
    const r = CrearVentaSchema.safeParse({ lineas: [linea(1), linea(1)], metodoPago: 'EFECTIVO' });
    expect(r.error?.issues[0]?.message).toBe('Cada tipo de pan puede ir una sola vez');
  });
  it('rechaza venta sin líneas', () => {
    expect(CrearVentaSchema.safeParse({ lineas: [], metodoPago: 'EFECTIVO' }).error?.issues[0]?.message).toBe(
      'Agrega al menos un tipo de pan',
    );
  });
  it.each([0, -1, 1.5])('valor %s → "Ingresa una cantidad válida"', (valor) => {
    const r = CrearVentaSchema.safeParse({ lineas: [linea(1, valor)], metodoPago: 'EFECTIVO' });
    expect(r.error?.issues[0]?.message).toBe('Ingresa una cantidad válida');
  });
  it('rechaza método de pago desconocido', () => {
    expect(CrearVentaSchema.safeParse({ lineas: [linea(1)], metodoPago: 'TARJETA' }).success).toBe(false);
  });
});

describe('textoEntrega', () => {
  it('con vendaje', () => expect(textoEntrega({ panesPagados: 100, panesVendaje: 15, panesEntregados: 115 })).toBe('115 panes (100 + 15 de vendaje)'));
  it('sin vendaje', () => expect(textoEntrega({ panesPagados: 10, panesVendaje: 0, panesEntregados: 10 })).toBe('10 panes'));
  it('singular', () => expect(textoEntrega({ panesPagados: 1, panesVendaje: 0, panesEntregados: 1 })).toBe('1 pan'));
});

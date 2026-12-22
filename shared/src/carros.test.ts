import { describe, expect, it } from 'vitest';
import { calcularStock, calcularTotalCarro, textoCarro } from './carros';
import { CrearCarroSchema, EditarCarroSchema, FiltroFechaSchema } from './esquemas/carros';

describe('total del carro', () => {
  it('latas completas × panes por lata + última lata incompleta', () => {
    expect(calcularTotalCarro({ latasCompletas: 7, panesPorLata: 20, panesUltimaLata: 10 })).toBe(150);
    expect(calcularTotalCarro({ latasCompletas: 30, panesPorLata: 20, panesUltimaLata: 0 })).toBe(600);
    expect(calcularTotalCarro({ latasCompletas: 0, panesPorLata: 18, panesUltimaLata: 5 })).toBe(5);
  });
  it('texto de vista previa', () => {
    expect(textoCarro({ latasCompletas: 7, panesPorLata: 20, panesUltimaLata: 10 })).toBe('7 latas × 20 + 10 = 150 panes');
    expect(textoCarro({ latasCompletas: 1, panesPorLata: 18, panesUltimaLata: 0 })).toBe('1 lata × 18 = 18 panes');
  });
});

describe('stock', () => {
  it('600 producidos − (500 + 75 de vendaje) = 25', () => {
    expect(calcularStock(600, 575)).toEqual({ producido: 600, entregado: 575, queda: 25 });
  });
  it('puede quedar negativo (no bloquea)', () => {
    expect(calcularStock(100, 130).queda).toBe(-30);
  });
});

describe('CrearCarroSchema', () => {
  const base = { fecha: '2026-12-19', tipoPanId: 1, latasCompletas: 7, panesPorLata: 20, panesUltimaLata: 10 };
  it('acepta un carro válido; última lata por defecto 0', () => {
    expect(CrearCarroSchema.safeParse(base).success).toBe(true);
    const { panesUltimaLata: _, ...sinUltima } = base;
    expect(CrearCarroSchema.parse(sinUltima).panesUltimaLata).toBe(0);
  });
  it.each([
    [{ panesUltimaLata: 20 }, 'La última lata debe tener menos panes que una lata completa'],
    [{ latasCompletas: 0, panesUltimaLata: 0 }, 'El carro debe tener al menos 1 pan'],
    [{ panesPorLata: 0 }, 'Los panes por lata deben ser al menos 1'],
    [{ latasCompletas: -1 }, 'Las latas completas no pueden ser negativas'],
    [{ fecha: '2026-13-01' }, 'La fecha debe tener el formato AAAA-MM-DD'],
    [{ latasCompletas: 2.5 }, 'Las latas completas debe ser un número entero'],
  ])('rechaza %o', (cambio, mensaje) => {
    const r = CrearCarroSchema.safeParse({ ...base, ...cambio });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(mensaje);
  });
});

describe('EditarCarroSchema y FiltroFechaSchema', () => {
  it('editar exige al menos un cambio', () => {
    expect(EditarCarroSchema.safeParse({}).error?.issues[0]?.message).toBe('No hay cambios para guardar');
    expect(EditarCarroSchema.safeParse({ latasCompletas: 3 }).success).toBe(true);
  });
  it('fecha opcional y válida', () => {
    expect(FiltroFechaSchema.parse({})).toEqual({});
    expect(FiltroFechaSchema.safeParse({ fecha: 'ayer' }).success).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { TipoPanSchema } from './tipo-pan';
import { LineaVentaSchema } from './linea-venta';

describe('TipoPanSchema', () => {
  const valido = {
    nombre: 'Pan normal',
    precioCentavos: 80,
    vendajePorcentaje: 15,
    umbralVendajeCentavos: 1000,
    panesPorLata: 20,
  };

  it('acepta un tipo de pan válido', () => {
    expect(TipoPanSchema.safeParse(valido).success).toBe(true);
  });

  it.each([
    ['nombre vacío', { nombre: '   ' }],
    ['precio 0', { precioCentavos: 0 }],
    ['precio decimal', { precioCentavos: 0.8 }],
    ['vendaje negativo', { vendajePorcentaje: -1 }],
    ['vendaje > 100', { vendajePorcentaje: 101 }],
    ['umbral negativo', { umbralVendajeCentavos: -1 }],
    ['panes por lata 0', { panesPorLata: 0 }],
    ['precio como texto', { precioCentavos: '80' }],
  ])('rechaza %s', (_d, cambio) => {
    expect(TipoPanSchema.safeParse({ ...valido, ...cambio }).success).toBe(false);
  });

  it('los mensajes de error están en español', () => {
    const r = TipoPanSchema.safeParse({ ...valido, vendajePorcentaje: 150 });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('El vendaje no puede ser mayor que 100 %');
  });
});

describe('LineaVentaSchema', () => {
  it.each([
    { tipoPanId: 1, modo: 'CANTIDAD', valor: 100 },
    { tipoPanId: 2, modo: 'BOLIVIANOS', valor: 1000 },
  ])('acepta %o', (linea) => {
    expect(LineaVentaSchema.safeParse(linea).success).toBe(true);
  });

  it.each([
    ['tipoPanId 0', { tipoPanId: 0, modo: 'CANTIDAD', valor: 1 }],
    ['modo desconocido', { tipoPanId: 1, modo: 'KILOS', valor: 1 }],
    ['valor 0', { tipoPanId: 1, modo: 'CANTIDAD', valor: 0 }],
    ['valor decimal', { tipoPanId: 1, modo: 'BOLIVIANOS', valor: 10.5 }],
    ['valor negativo', { tipoPanId: 1, modo: 'CANTIDAD', valor: -3 }],
    ['falta valor', { tipoPanId: 1, modo: 'CANTIDAD' }],
  ])('rechaza %s', (_d, linea) => {
    expect(LineaVentaSchema.safeParse(linea).success).toBe(false);
  });

  it('mensaje en español para modo inválido', () => {
    const r = LineaVentaSchema.safeParse({ tipoPanId: 1, modo: 'KILOS', valor: 1 });
    expect(r.error?.issues[0]?.message).toBe('El modo debe ser CANTIDAD o BOLIVIANOS');
  });
});

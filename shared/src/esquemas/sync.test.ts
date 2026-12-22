import { describe, expect, it } from 'vitest';
import {
  armarVentaLocal,
  esUuid,
  generarUuid,
  horaCorregida,
  LoteVentasSchema,
  medirDesfase,
  textoTrasCierre,
  verificarVentaSync,
  VentaSyncSchema,
} from './sync';
import { ErrorMontoInsuficiente } from '../calculo-venta';

const normal = { id: 1, precioCentavos: 50, vendajePorcentaje: 15, umbralVendajeCentavos: 1000 };
const hamburguesa = { id: 2, precioCentavos: 90, vendajePorcentaje: 10, umbralVendajeCentavos: 1000 };

const base = {
  uuid: '6f1c2c1e-3b1a-4c55-9a77-0d3c1f2b4a10',
  turnoId: 7,
  tipos: [normal, hamburguesa],
  clienteId: null,
  metodoPago: 'EFECTIVO' as const,
  creadaEnDispositivo: '2026-12-22T14:00:00.000Z',
  desfaseMs: 0,
  sinConexion: true,
};

describe('generarUuid', () => {
  it('genera UUID v4 válidos y distintos', () => {
    const a = generarUuid();
    const b = generarUuid();
    expect(esUuid(a)).toBe(true);
    expect(esUuid(b)).toBe(true);
    expect(a).not.toBe(b);
  });
});

describe('horaCorregida (L2/L3)', () => {
  it('suma el desfase medido en la última conexión', () => {
    const r = horaCorregida('2026-12-22T14:00:00.000Z', 120_000);
    expect(r.hora.toISOString()).toBe('2026-12-22T14:02:00.000Z');
    expect(r.relojDudoso).toBe(false);
  });
  it('sin medición → hora del dispositivo y reloj dudoso', () => {
    const r = horaCorregida('2026-12-22T14:00:00.000Z', null);
    expect(r.hora.toISOString()).toBe('2026-12-22T14:00:00.000Z');
    expect(r.relojDudoso).toBe(true);
  });
  it('más de 10 min de desfase → corrige y marca dudoso', () => {
    const r = horaCorregida('2026-12-22T14:00:00.000Z', -11 * 60_000);
    expect(r.hora.toISOString()).toBe('2026-12-22T13:49:00.000Z');
    expect(r.relojDudoso).toBe(true);
  });
  it('medirDesfase usa el punto medio del viaje', () => {
    const antes = Date.parse('2026-12-22T14:00:00.000Z');
    expect(medirDesfase(antes, antes + 200, '2026-12-22T14:05:00.100Z')).toBe(300_000);
  });
});

describe('armarVentaLocal + verificarVentaSync', () => {
  it('Normal por cantidad con vendaje (mismo cálculo que el servidor)', () => {
    const v = armarVentaLocal({ ...base, lineas: [{ tipoPanId: 1, modo: 'CANTIDAD', valor: 100 }] });
    expect(v.lineas[0]).toMatchObject({ panesPagados: 100, panesVendaje: 15, panesEntregados: 115, montoCentavos: 5000, precioCentavos: 50 });
    expect(v.totalCentavos).toBe(5000);
    expect(VentaSyncSchema.safeParse(v).success).toBe(true);
    expect(verificarVentaSync(v)).toBeNull();
  });
  it('Hamburguesa por Bs y Ambos', () => {
    const v = armarVentaLocal({
      ...base,
      lineas: [
        { tipoPanId: 2, modo: 'BOLIVIANOS', valor: 1000 },
        { tipoPanId: 1, modo: 'CANTIDAD', valor: 4 },
      ],
    });
    expect(v.lineas[0]).toMatchObject({ panesPagados: 11, panesVendaje: 1, montoCentavos: 1000 });
    expect(v.totalCentavos).toBe(1200);
    expect(verificarVentaSync(v)).toBeNull();
  });
  it('monto insuficiente → error de calcularLinea', () => {
    expect(() => armarVentaLocal({ ...base, lineas: [{ tipoPanId: 2, modo: 'BOLIVIANOS', valor: 50 }] })).toThrow(ErrorMontoInsuficiente);
  });
  it('detecta montos alterados', () => {
    const v = armarVentaLocal({ ...base, lineas: [{ tipoPanId: 1, modo: 'CANTIDAD', valor: 10 }] });
    expect(verificarVentaSync({ ...v, lineas: [{ ...v.lineas[0]!, montoCentavos: 400 }], totalCentavos: 400 })).toBe('Los montos no coinciden con el cálculo');
    expect(verificarVentaSync({ ...v, totalCentavos: 1 })).toBe('Los montos no coinciden con el cálculo');
    expect(verificarVentaSync({ ...v, lineas: [{ ...v.lineas[0]!, panesVendaje: 5, panesEntregados: 15 }] })).toBe('Los montos no coinciden con el cálculo');
  });
});

describe('LoteVentasSchema', () => {
  it('rechaza más de 50 ventas', () => {
    const v = armarVentaLocal({ ...base, lineas: [{ tipoPanId: 1, modo: 'CANTIDAD', valor: 1 }] });
    const r = LoteVentasSchema.safeParse({ cajeroId: 1, ventas: Array.from({ length: 51 }, () => ({ ...v, uuid: generarUuid() })) });
    expect(r.error?.issues[0]?.message).toBe('Lote demasiado grande (máx. 50)');
  });
});

describe('textoTrasCierre', () => {
  it('ventas y carros', () => {
    expect(textoTrasCierre(3, 1, '22/12/2026')).toBe('3 ventas y 1 carro del 22/12/2026 llegaron después del cierre: reabre el día y vuelve a cerrarlo');
    expect(textoTrasCierre(1, 0, '22/12/2026')).toBe('1 venta del 22/12/2026 llegó después del cierre: reabre el día y vuelve a cerrarlo');
  });
});

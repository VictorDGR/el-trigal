import { describe, expect, it } from 'vitest';
import { AbrirTurnoSchema, CerrarTurnoSchema, FiltroTurnosSchema } from './turnos';
import { formatearFechaHora, inicioDelDiaNegocio, inicioDelDiaSiguienteNegocio } from '../fecha-negocio';

describe('AbrirTurnoSchema / CerrarTurnoSchema', () => {
  it('acepta 0 y montos enteros', () => {
    expect(AbrirTurnoSchema.safeParse({ efectivoInicialCentavos: 0 }).success).toBe(true);
    expect(CerrarTurnoSchema.safeParse({ efectivoContadoCentavos: 15050 }).success).toBe(true);
  });
  it.each([-1, 10.5, '100', 100_000_001])('rechaza %s', (monto) => {
    expect(AbrirTurnoSchema.safeParse({ efectivoInicialCentavos: monto }).success).toBe(false);
  });
  it('observación vacía queda como undefined', () => {
    expect(CerrarTurnoSchema.parse({ efectivoContadoCentavos: 0, observacion: '   ' }).observacion).toBeUndefined();
  });
});

describe('FiltroTurnosSchema', () => {
  it('acepta filtros opcionales y convierte cajeroId', () => {
    expect(FiltroTurnosSchema.parse({ desde: '2026-12-01', hasta: '2026-12-19', cajeroId: '2' })).toEqual({
      desde: '2026-12-01',
      hasta: '2026-12-19',
      cajeroId: 2,
    });
    expect(FiltroTurnosSchema.parse({})).toEqual({});
  });
  it.each([
    [{ desde: '2026-02-30' }],
    [{ hasta: '19/12/2026' }],
    [{ cajeroId: 'abc' }],
    [{ desde: '2026-12-20', hasta: '2026-12-19' }],
  ])('rechaza %o', (f) => expect(FiltroTurnosSchema.safeParse(f).success).toBe(false));
});

describe('días en America/La_Paz (UTC−4)', () => {
  it('el día empieza a las 04:00 UTC y termina antes del siguiente', () => {
    expect(inicioDelDiaNegocio('2026-12-19').toISOString()).toBe('2026-12-19T04:00:00.000Z');
    expect(inicioDelDiaSiguienteNegocio('2026-12-31').toISOString()).toBe('2027-01-01T04:00:00.000Z');
  });
  it('formatearFechaHora muestra la hora de La Paz', () => {
    expect(formatearFechaHora('2026-12-19T12:05:00Z')).toBe('19/12/2026 08:05');
  });
});

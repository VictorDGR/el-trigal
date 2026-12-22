import { describe, expect, it } from 'vitest';
import { calcularDiferencia, calcularResumenTurno, estadoArqueo, type VentaParaArqueo } from './arqueo';

const v = (metodoPago: 'EFECTIVO' | 'QR', totalCentavos: number, estado: 'VALIDA' | 'ANULADA' = 'VALIDA'): VentaParaArqueo => ({
  metodoPago,
  totalCentavos,
  estado,
});

describe('calcularResumenTurno', () => {
  const ventas = [v('EFECTIVO', 8000), v('EFECTIVO', 1000), v('QR', 4500), v('EFECTIVO', 9999, 'ANULADA'), v('QR', 500, 'ANULADA')];

  it('esperado = inicial + ventas válidas en efectivo; QR y anuladas no suman', () => {
    expect(calcularResumenTurno(20000, ventas)).toEqual({
      ventas: 3,
      totalEfectivoCentavos: 9000,
      totalQrCentavos: 4500,
      efectivoEsperadoCentavos: 29000,
    });
  });

  it('las ventas QR no suman al efectivo esperado', () => {
    expect(calcularResumenTurno(5000, [v('QR', 100000)]).efectivoEsperadoCentavos).toBe(5000);
  });

  it('turno sin ventas: esperado = inicial', () => {
    expect(calcularResumenTurno(15000, [])).toEqual({
      ventas: 0,
      totalEfectivoCentavos: 0,
      totalQrCentavos: 0,
      efectivoEsperadoCentavos: 15000,
    });
  });
});

describe('arqueo: diferencia = contado − esperado', () => {
  it('exacto', () => {
    expect(calcularDiferencia(29000, 29000)).toBe(0);
    expect(estadoArqueo(0)).toBe('EXACTO');
  });
  it('sobrante (positiva)', () => {
    expect(calcularDiferencia(29550, 29000)).toBe(550);
    expect(estadoArqueo(550)).toBe('SOBRA');
  });
  it('faltante (negativa)', () => {
    expect(calcularDiferencia(28000, 29000)).toBe(-1000);
    expect(estadoArqueo(-1000)).toBe('FALTA');
  });
});

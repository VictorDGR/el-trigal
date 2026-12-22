import { describe, expect, it } from 'vitest';
import { formatearBs, MONTO_MAXIMO_CENTAVOS, parsearBs } from './dinero';

describe('formatearBs', () => {
  it.each([
    [8000, 'Bs 80,00'],
    [80, 'Bs 0,80'],
    [0, 'Bs 0,00'],
    [125050, 'Bs 1.250,50'],
    [100000000, 'Bs 1.000.000,00'],
    [-350, '-Bs 3,50'],
  ])('%i → %s', (c, texto) => expect(formatearBs(c)).toBe(texto));
});

describe('parsearBs', () => {
  it.each([
    ['150', 15000],
    ['150,5', 15050],
    ['150,50', 15050],
    ['150.50', 15050],
    ['0,80', 80],
    ['1.250', 125000],
    ['1.250,50', 125050],
    [' 20 ', 2000],
    ['0', 0],
  ])('"%s" → %i', (texto, c) => expect(parsearBs(texto)).toBe(c));

  it.each(['', 'abc', '-5', '1,234', '10,', ',5', '1.2.3', '1e3'])('"%s" → null', (texto) => {
    expect(parsearBs(texto)).toBeNull();
  });

  it('rechaza montos mayores al máximo', () => {
    expect(parsearBs('1000000')).toBe(MONTO_MAXIMO_CENTAVOS);
    expect(parsearBs('1000000,01')).toBeNull();
  });
});

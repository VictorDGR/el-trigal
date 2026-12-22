import { describe, expect, it } from 'vitest';
import { agregarDigito, borrarDigito, pinListo } from './pin';

describe('lógica del teclado de PIN', () => {
  it('agrega dígitos hasta 6 como máximo', () => {
    let pin = '';
    for (const d of '1234567') pin = agregarDigito(pin, d);
    expect(pin).toBe('123456');
  });
  it('ignora lo que no es un dígito', () => {
    expect(agregarDigito('12', 'a')).toBe('12');
    expect(agregarDigito('12', '10')).toBe('12');
  });
  it('borra el último dígito', () => {
    expect(borrarDigito('123')).toBe('12');
    expect(borrarDigito('')).toBe('');
  });
  it('Entrar solo con 4 a 6 dígitos', () => {
    expect(pinListo('123')).toBe(false);
    expect(pinListo('1234')).toBe(true);
    expect(pinListo('123456')).toBe(true);
    expect(pinListo('1234567')).toBe(false);
  });
});

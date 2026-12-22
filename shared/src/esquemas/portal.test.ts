import { describe, expect, it } from 'vitest';
import { normalizarCelular, PerfilClienteSchema, SolicitarVinculoSchema, RechazarVinculoSchema, MENSAJE_CELULAR } from './portal';

describe('normalizarCelular (SPEC-009 P6)', () => {
  it.each([
    ['71234567', '71234567'],
    ['7123 4567', '71234567'],
    ['+591 71234567', '71234567'],
    ['+591 7123 4567', '71234567'],
    ['591-6123-4567', '61234567'],
    ['59171234567', '71234567'],
    [' 6.123.45.67 ', '61234567'],
    ['(+591) 71234567', '71234567'],
  ])('%s → %s', (entrada, esperado) => {
    expect(normalizarCelular(entrada)).toBe(esperado);
  });

  it.each(['21234567', '7123456', '712345678', '+54 71234567', '+591 2123 4567', 'abc', '', '+59171234567x'])('rechaza %s', (entrada) => {
    expect(normalizarCelular(entrada)).toBeNull();
  });
});

describe('PerfilClienteSchema', () => {
  const valido = { nombre: 'Rosa Mamani', celular: '+591 7123 4567', nombreTienda: 'Tienda Rosita' };

  it('guarda el celular normalizado y recorta espacios', () => {
    expect(PerfilClienteSchema.parse({ ...valido, nombre: '  Rosa Mamani ' })).toEqual({
      nombre: 'Rosa Mamani',
      celular: '71234567',
      nombreTienda: 'Tienda Rosita',
    });
  });

  it('celular inválido → mensaje en español', () => {
    const r = PerfilClienteSchema.safeParse({ ...valido, celular: '21234567' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(MENSAJE_CELULAR);
  });

  it.each([
    [{ nombre: 'R' }, 'El nombre debe tener entre 2 y 80 caracteres'],
    [{ nombre: 'x'.repeat(81) }, 'El nombre debe tener entre 2 y 80 caracteres'],
    [{ nombreTienda: ' ' }, 'El nombre de la tienda debe tener entre 2 y 80 caracteres'],
  ])('largos: %o', (cambio, mensaje) => {
    const r = PerfilClienteSchema.safeParse({ ...valido, ...cambio });
    expect(r.error?.issues[0]?.message).toBe(mensaje);
  });
});

describe('SolicitarVinculoSchema', () => {
  it('acepta "soy nuevo" y "ya compro" con nota opcional', () => {
    expect(SolicitarVinculoSchema.parse({ yaCompro: false })).toEqual({ yaCompro: false });
    expect(SolicitarVinculoSchema.parse({ yaCompro: true, nota: ' Doña Rosa ' })).toEqual({ yaCompro: true, nota: 'Doña Rosa' });
    expect(SolicitarVinculoSchema.parse({ yaCompro: true, nota: '' })).toEqual({ yaCompro: true });
  });

  it('nota de más de 200 caracteres → error', () => {
    const r = SolicitarVinculoSchema.safeParse({ yaCompro: true, nota: 'x'.repeat(201) });
    expect(r.error?.issues[0]?.message).toBe('La nota puede tener hasta 200 caracteres');
  });

  it('sin yaCompro → error en español', () => {
    const r = SolicitarVinculoSchema.safeParse({});
    expect(r.error?.issues[0]?.message).toBe('Indica si ya compras en El Trigal');
  });
});

describe('RechazarVinculoSchema', () => {
  it('exige comentario', () => {
    expect(RechazarVinculoSchema.safeParse({ comentario: ' ' }).error?.issues[0]?.message).toBe('Escribe un comentario para el cliente');
  });
});

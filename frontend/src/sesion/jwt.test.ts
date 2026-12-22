import { describe, expect, it } from 'vitest';
import { expiracionMs, tokenVigente } from './jwt';

const base64url = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (contenido: object) => `${base64url({ alg: 'HS256' })}.${base64url(contenido)}.firma`;

describe('expiración del token', () => {
  it('lee exp en milisegundos', () => {
    expect(expiracionMs(token({ sub: 1, exp: 2_000_000_000 }))).toBe(2_000_000_000_000);
  });
  it('token mal formado → null', () => {
    expect(expiracionMs('no-es-un-token')).toBeNull();
    expect(expiracionMs('a.%%%.c')).toBeNull();
  });
  it('vigente solo antes de exp', () => {
    const t = token({ exp: 1000 });
    expect(tokenVigente(t, 999_000)).toBe(true);
    expect(tokenVigente(t, 1_000_000)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { fechaNegocio } from './fecha-negocio';

describe('fechaNegocio (America/La_Paz, UTC-4)', () => {
  it('a las 02:00 UTC todavía es el día anterior en La Paz', () => {
    expect(fechaNegocio(new Date('2026-03-15T02:00:00Z'))).toBe('2026-03-14');
  });

  it('a las 04:00 UTC ya es el nuevo día en La Paz', () => {
    expect(fechaNegocio(new Date('2026-03-15T04:00:00Z'))).toBe('2026-03-15');
  });

  it('formato YYYY-MM-DD con ceros', () => {
    expect(fechaNegocio(new Date('2026-01-05T12:00:00Z'))).toBe('2026-01-05');
  });
});

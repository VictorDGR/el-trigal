import { describe, expect, it } from 'vitest';
import { etiquetaFecha, textoEntrega } from './texto';

describe('textos de reservas (SPEC-011)', () => {
  it('entrega con y sin yapa', () => {
    expect(textoEntrega(100, 115)).toBe('115 panes (100 + 15 de yapa)');
    expect(textoEntrega(50, 50)).toBe('50 panes');
    expect(textoEntrega(1, 1)).toBe('1 pan');
  });
  it('fecha relativa en La Paz', () => {
    const ahora = new Date('2026-12-19T12:00:00Z'); // sábado
    expect(etiquetaFecha('2026-12-19', ahora)).toBe('Hoy');
    expect(etiquetaFecha('2026-12-20', ahora)).toBe('Mañana');
    expect(etiquetaFecha('2026-12-24', ahora)).toBe('jue 24/12');
  });
});

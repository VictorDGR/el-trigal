import { describe, expect, it } from 'vitest';
import { medidasEscaladas } from './optimizarImagen';

describe('medidasEscaladas (SPEC-010 P3)', () => {
  it('limita el lado mayor a 1600 px manteniendo la proporción', () => {
    expect(medidasEscaladas(4000, 3000)).toEqual({ ancho: 1600, alto: 1200 });
    expect(medidasEscaladas(3000, 4000)).toEqual({ ancho: 1200, alto: 1600 });
  });
  it('nunca agranda', () => {
    expect(medidasEscaladas(800, 600)).toEqual({ ancho: 800, alto: 600 });
  });
});

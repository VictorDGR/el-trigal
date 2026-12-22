import { describe, expect, it } from 'vitest';
import { enlaceWhatsApp, ilustracionPara, partirTitulo } from './texto';

describe('portada (SPEC-010)', () => {
  it('parte el título en la palabra destacada', () => {
    expect(partirTitulo('Pan calientito, recién salido del horno', 'calientito')).toEqual({ antes: 'Pan ', destacado: 'calientito', despues: ', recién salido del horno' });
    expect(partirTitulo('Pan Calientito', 'calientito')).toEqual({ antes: 'Pan ', destacado: 'Calientito', despues: '' });
    expect(partirTitulo('Pan rico', 'baguette')).toEqual({ antes: 'Pan rico', destacado: '', despues: '' });
  });

  it('elige la ilustración por el nombre', () => {
    expect(ilustracionPara('Pan hamburguesa')).toBe('hamburguesa');
    expect(ilustracionPara('Pan normal')).toBe('normal');
  });

  it('arma el enlace de WhatsApp', () => {
    expect(enlaceWhatsApp('59171234567')).toBe('https://wa.me/59171234567?text=Hola%20El%20Trigal%2C%20quiero%20consultar%20por%20el%20pan.');
  });
});

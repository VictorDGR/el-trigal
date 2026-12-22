import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { razonContraste } from './contraste';
import { cx, variantes } from './cx';

// Lee los tokens reales de index.css: si alguien cambia un color, la prueba lo revisa.
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
const tokens = Object.fromEntries([...css.matchAll(/--color-([\w-]+):\s*(oklch\([^)]+\))/g)].map((m) => [m[1], m[2]]));
const c = (nombre: string) => {
  const v = tokens[nombre];
  if (!v) throw new Error(`Falta el token --color-${nombre}`);
  return v;
};

describe('contraste de los tokens (WCAG 2.2 AA, SPEC-008 §2.1)', () => {
  const texto: [string, string][] = [
    ['texto', 'fondo'],
    ['texto', 'superficie'],
    ['texto', 'superficie-hundida'],
    ['texto-suave', 'fondo'],
    ['texto-suave', 'superficie'],
    ['texto-suave', 'superficie-hundida'],
    ['sobre-primario', 'primario'],
    ['sobre-primario', 'primario-hover'],
    ['sobre-primario', 'primario-presionado'],
    ['sobre-primario', 'peligro'],
    ['sobre-primario', 'exito'],
    ['sobre-acento', 'acento'],
    ['sobre-acento', 'acento-suave'],
    ['primario', 'superficie'],
    ['primario', 'acento-suave'],
    ['exito', 'exito-suave'],
    ['exito', 'superficie'],
    ['peligro', 'peligro-suave'],
    ['peligro', 'superficie'],
    ['aviso', 'aviso-suave'],
    // SPEC-010: palabra destacada del hero
    ['acento-texto', 'fondo'],
    ['acento-texto', 'superficie'],
  ];
  it.each(texto)('texto %s sobre %s ≥ 4.5:1', (a, b) => {
    expect(razonContraste(c(a), c(b))).toBeGreaterThanOrEqual(4.5);
  });

  const noTexto: [string, string][] = [
    ['borde-control', 'superficie'],
    ['borde-control', 'fondo'],
    ['foco', 'superficie'],
    ['foco', 'fondo'],
  ];
  it.each(noTexto)('borde/foco %s sobre %s ≥ 3:1', (a, b) => {
    expect(razonContraste(c(a), c(b))).toBeGreaterThanOrEqual(3);
  });

  // SPEC-008 Etapa C: variante oscura "noche" (login y entrada de clientes)
  const noche: [string, string][] = [
    ['noche-texto', 'noche-fondo'],
    ['noche-texto', 'noche-superficie'],
    ['noche-texto', 'noche-elevada'],
    ['noche-texto-suave', 'noche-fondo'],
    ['noche-texto-suave', 'noche-superficie'],
    ['oro', 'noche-fondo'],
    ['oro', 'noche-superficie'],
    ['sobre-oro', 'oro'],
    ['sobre-oro', 'oro-intenso'],
    ['noche-exito', 'noche-superficie'],
    ['noche-aviso', 'noche-superficie'],
    ['noche-peligro', 'noche-superficie'],
    ['noche-peligro', 'noche-peligro-suave'],
    ['noche-texto', 'noche-peligro-suave'],
  ];
  it.each(noche)('noche: texto %s sobre %s ≥ 4.5:1', (a, b) => {
    expect(razonContraste(c(a), c(b))).toBeGreaterThanOrEqual(4.5);
  });
  const nocheControles: [string, string][] = [
    ['noche-control', 'noche-superficie'],
    ['noche-control', 'noche-fondo'],
    ['oro', 'noche-elevada'],
    ['foco', 'noche-fondo'],
    ['foco', 'noche-superficie'],
  ];
  it.each(nocheControles)('noche: borde/foco %s sobre %s ≥ 3:1', (a, b) => {
    expect(razonContraste(c(a), c(b))).toBeGreaterThanOrEqual(3);
  });

  it('el blanco sobre el dorado NO alcanza: por eso sobre-acento es café', () => {
    expect(razonContraste('oklch(100% 0 0)', c('acento'))).toBeLessThan(4.5);
  });
});

describe('helper de variantes', () => {
  const b = variantes('base', { tamano: { md: 't-md', lg: 't-lg' }, tono: { a: 'c-a', b: 'c-b' } }, { tamano: 'md', tono: 'a' });
  it('usa los valores por defecto', () => expect(b()).toBe('base t-md c-a'));
  it('aplica lo elegido', () => expect(b({ tamano: 'lg', tono: 'b' })).toBe('base t-lg c-b'));
  it('cx ignora vacíos', () => expect(cx('a', false, null, undefined, 'b')).toBe('a b'));
});

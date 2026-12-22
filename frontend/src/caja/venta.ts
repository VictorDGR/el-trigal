import {
  calcularLinea,
  ErrorMontoInsuficiente,
  type ModoVenta,
  type ResultadoLinea,
  type TipoPanApi,
} from '@el-trigal/shared';

/** Máximo de dígitos en el teclado de venta. */
export const MAX_DIGITOS = 5;

export function nombreCorto(nombre: string): string {
  const sinPan = nombre.replace(/^pan\s+/i, '');
  return sinPan.charAt(0).toUpperCase() + sinPan.slice(1);
}

export function esHamburguesa(tipo: Pick<TipoPanApi, 'nombre'>): boolean {
  return /hambur/i.test(tipo.nombre);
}

/** Atajos de SPEC-004: Normal → 50, 100, 200; Hamburguesa → 100, 150, 200; Bs → 5, 10, 20, 50. */
export function atajos(modo: ModoVenta, tipo: Pick<TipoPanApi, 'nombre'> | null): number[] {
  if (modo === 'BOLIVIANOS') return [5, 10, 20, 50];
  return tipo && esHamburguesa(tipo) ? [100, 150, 200] : [50, 100, 200];
}

export function agregarDigito(texto: string, d: string): string {
  if (!/^\d$/.test(d) || texto.length >= MAX_DIGITOS) return texto;
  return texto === '0' ? d : texto + d;
}

export interface LineaPantalla {
  tipo: TipoPanApi;
  modo: ModoVenta;
  /** Lo que se envía al backend: panes (CANTIDAD) o centavos (BOLIVIANOS). */
  valor: number;
  resultado: ResultadoLinea | null;
  error: string | null;
}

/**
 * Arma una línea para la ayuda en vivo con `calcularLinea` de /shared (misma fórmula que el backend).
 * En modo Bs el texto son bolivianos enteros → centavos.
 */
export function lineaPantalla(tipo: TipoPanApi, modo: ModoVenta, texto: string): LineaPantalla | null {
  if (texto === '' || Number(texto) === 0) return null;
  const valor = modo === 'BOLIVIANOS' ? Number(texto) * 100 : Number(texto);
  try {
    return { tipo, modo, valor, resultado: calcularLinea(tipo, modo, valor), error: null };
  } catch (e) {
    const error = e instanceof ErrorMontoInsuficiente ? 'Monto insuficiente para 1 pan' : 'Ingresa una cantidad válida';
    return { tipo, modo, valor, resultado: null, error };
  }
}

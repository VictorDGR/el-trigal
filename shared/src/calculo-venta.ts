/**
 * Cálculo de venta — ÚNICA fuente de verdad (Constitución §3 y §4.3).
 * Todos los montos son centavos enteros. Solo aritmética entera.
 */

export type ModoVenta = 'CANTIDAD' | 'BOLIVIANOS';

export interface TipoPanCalculo {
  precioCentavos: number;
  vendajePorcentaje: number;
  umbralVendajeCentavos: number;
}

export interface ResultadoLinea {
  panesPagados: number;
  panesVendaje: number;
  panesEntregados: number;
  montoCentavos: number;
}

export interface EntradaLinea {
  tipo: TipoPanCalculo;
  modo: ModoVenta;
  valor: number;
}

export interface ResultadoVenta {
  lineas: ResultadoLinea[];
  totalCentavos: number;
  totalPanesEntregados: number;
}

export class ErrorMontoInsuficiente extends Error {
  constructor() {
    super('Monto insuficiente');
    this.name = 'ErrorMontoInsuficiente';
  }
}

export class ErrorValorInvalido extends Error {
  constructor(mensaje = 'El valor debe ser un número entero mayor que cero') {
    super(mensaje);
    this.name = 'ErrorValorInvalido';
  }
}

/** División entera hacia abajo para enteros no negativos, sin pasar por decimales. */
function dividirHaciaAbajo(dividendo: number, divisor: number): number {
  return (dividendo - (dividendo % divisor)) / divisor;
}

export function calcularLinea(
  tipo: TipoPanCalculo,
  modo: ModoVenta,
  valor: number,
): ResultadoLinea {
  if (!Number.isInteger(valor) || valor <= 0) {
    throw new ErrorValorInvalido();
  }

  let panesPagados: number;
  let montoCentavos: number;

  if (modo === 'CANTIDAD') {
    panesPagados = valor;
    montoCentavos = valor * tipo.precioCentavos;
  } else if (modo === 'BOLIVIANOS') {
    panesPagados = dividirHaciaAbajo(valor, tipo.precioCentavos);
    montoCentavos = valor;
  } else {
    throw new ErrorValorInvalido('Modo de venta inválido');
  }

  if (panesPagados === 0) {
    throw new ErrorMontoInsuficiente();
  }

  const panesVendaje =
    montoCentavos >= tipo.umbralVendajeCentavos
      ? dividirHaciaAbajo(panesPagados * tipo.vendajePorcentaje, 100)
      : 0;

  return {
    panesPagados,
    panesVendaje,
    panesEntregados: panesPagados + panesVendaje,
    montoCentavos,
  };
}

export function calcularVenta(lineas: EntradaLinea[]): ResultadoVenta {
  const resultados = lineas.map((l) => calcularLinea(l.tipo, l.modo, l.valor));
  return {
    lineas: resultados,
    totalCentavos: resultados.reduce((s, r) => s + r.montoCentavos, 0),
    totalPanesEntregados: resultados.reduce((s, r) => s + r.panesEntregados, 0),
  };
}

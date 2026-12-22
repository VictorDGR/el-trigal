/** Cálculos del turno de caja (SPEC-003). Única fuente: la usan backend y frontend. */

export interface VentaParaArqueo {
  metodoPago: 'EFECTIVO' | 'QR';
  estado: 'VALIDA' | 'ANULADA';
  totalCentavos: number;
}

export interface ResumenTurno {
  ventas: number;
  totalEfectivoCentavos: number;
  totalQrCentavos: number;
  efectivoEsperadoCentavos: number;
}

/** efectivo_esperado = efectivo_inicial + Σ ventas VÁLIDAS en EFECTIVO. Las QR no suman al efectivo. */
export function calcularResumenTurno(efectivoInicialCentavos: number, ventas: VentaParaArqueo[]): ResumenTurno {
  const validas = ventas.filter((v) => v.estado === 'VALIDA');
  const suma = (metodo: VentaParaArqueo['metodoPago']) =>
    validas.filter((v) => v.metodoPago === metodo).reduce((s, v) => s + v.totalCentavos, 0);
  const totalEfectivoCentavos = suma('EFECTIVO');
  return {
    ventas: validas.length,
    totalEfectivoCentavos,
    totalQrCentavos: suma('QR'),
    efectivoEsperadoCentavos: efectivoInicialCentavos + totalEfectivoCentavos,
  };
}

/** diferencia = contado − esperado (positiva = sobra, negativa = falta). */
export function calcularDiferencia(efectivoContadoCentavos: number, efectivoEsperadoCentavos: number): number {
  return efectivoContadoCentavos - efectivoEsperadoCentavos;
}

export type EstadoArqueo = 'EXACTO' | 'SOBRA' | 'FALTA';

export function estadoArqueo(diferenciaCentavos: number): EstadoArqueo {
  if (diferenciaCentavos === 0) return 'EXACTO';
  return diferenciaCentavos > 0 ? 'SOBRA' : 'FALTA';
}

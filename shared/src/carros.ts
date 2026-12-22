/** Carros y stock del día (Constitución §4.4 y §4.5, SPEC-005). */

export interface DatosLatas {
  latasCompletas: number;
  panesPorLata: number;
  panesUltimaLata: number;
}

/** total = latas_completas × panes_por_lata + panes_última_lata */
export function calcularTotalCarro({ latasCompletas, panesPorLata, panesUltimaLata }: DatosLatas): number {
  return latasCompletas * panesPorLata + panesUltimaLata;
}

/** "7 latas × 20 + 10 = 150 panes" */
export function textoCarro(d: DatosLatas): string {
  const latas = `${d.latasCompletas} ${d.latasCompletas === 1 ? 'lata' : 'latas'} × ${d.panesPorLata}`;
  const extra = d.panesUltimaLata > 0 ? ` + ${d.panesUltimaLata}` : '';
  const total = calcularTotalCarro(d);
  return `${latas}${extra} = ${total} ${total === 1 ? 'pan' : 'panes'}`;
}

export interface StockTipo {
  producido: number;
  entregado: number;
  queda: number;
}

/** stock = Σ panes de carros − Σ panes entregados de ventas VÁLIDAS (puede ser negativo: no bloquea). */
export function calcularStock(producido: number, entregado: number): StockTipo {
  return { producido, entregado, queda: producido - entregado };
}

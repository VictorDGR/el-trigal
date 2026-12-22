import { describe, expect, it } from 'vitest';
import { agregarDigito, atajos, lineaPantalla, nombreCorto } from './venta';

const NORMAL = { id: 1, nombre: 'Pan normal', precioCentavos: 80, vendajePorcentaje: 15, umbralVendajeCentavos: 1000, panesPorLata: 20 };
const HAMB = { id: 2, nombre: 'Pan hamburguesa', precioCentavos: 90, vendajePorcentaje: 0, umbralVendajeCentavos: 0, panesPorLata: 18 };

describe('ayuda en vivo de la pantalla de venta', () => {
  it('los 10 casos de SPEC-001 (lo que se ve en pantalla)', () => {
    const casos: [typeof NORMAL, 'CANTIDAD' | 'BOLIVIANOS', string, number, number, number][] = [
      [NORMAL, 'CANTIDAD', '100', 15, 115, 8000],
      [NORMAL, 'CANTIDAD', '10', 0, 10, 800],
      [NORMAL, 'CANTIDAD', '13', 1, 14, 1040],
      [NORMAL, 'BOLIVIANOS', '10', 1, 13, 1000],
      [NORMAL, 'BOLIVIANOS', '9', 0, 11, 900],
      [HAMB, 'CANTIDAD', '100', 0, 100, 9000],
      [HAMB, 'CANTIDAD', '150', 0, 150, 13500],
      [HAMB, 'BOLIVIANOS', '10', 0, 11, 1000],
    ];
    for (const [tipo, modo, texto, vendaje, entregados, cobro] of casos) {
      expect(lineaPantalla(tipo, modo, texto)?.resultado).toMatchObject({ panesVendaje: vendaje, panesEntregados: entregados, montoCentavos: cobro });
    }
    // Caso 9: 0,50 Bs no se puede escribir (Bs enteros); el mínimo, 1 Bs de pan normal, sí alcanza para 1 pan.
    expect(lineaPantalla(NORMAL, 'BOLIVIANOS', '1')?.resultado?.panesPagados).toBe(1);
    // Caso 10: Ambos
    const a = lineaPantalla(NORMAL, 'CANTIDAD', '100')!.resultado!;
    const b = lineaPantalla(HAMB, 'CANTIDAD', '50')!.resultado!;
    expect(a.panesEntregados + b.panesEntregados).toBe(165);
    expect(a.montoCentavos + b.montoCentavos).toBe(12500);
  });

  it('en modo Bs envía centavos', () => {
    expect(lineaPantalla(NORMAL, 'BOLIVIANOS', '10')?.valor).toBe(1000);
  });

  it('vacío o 0 → sin línea', () => {
    expect(lineaPantalla(NORMAL, 'CANTIDAD', '')).toBeNull();
    expect(lineaPantalla(NORMAL, 'CANTIDAD', '0')).toBeNull();
  });

  it('monto insuficiente se muestra como error', () => {
    const caro = { ...NORMAL, precioCentavos: 150 };
    expect(lineaPantalla(caro, 'BOLIVIANOS', '1')?.error).toBe('Monto insuficiente para 1 pan');
  });
});

describe('teclado y atajos', () => {
  it('máximo 5 dígitos y sin ceros a la izquierda', () => {
    let t = '';
    for (const d of '0123456') t = agregarDigito(t, d);
    expect(t).toBe('12345');
  });
  it('atajos por tipo y modo', () => {
    expect(atajos('CANTIDAD', NORMAL)).toEqual([50, 100, 200]);
    expect(atajos('CANTIDAD', HAMB)).toEqual([100, 150, 200]);
    expect(atajos('BOLIVIANOS', NORMAL)).toEqual([5, 10, 20, 50]);
  });
  it('nombre corto', () => {
    expect(nombreCorto('Pan normal')).toBe('Normal');
    expect(nombreCorto('Pan hamburguesa')).toBe('Hamburguesa');
  });
});

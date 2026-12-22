import { describe, expect, it } from 'vitest';
import { formatearEntero, formatearPorcentaje, leerAnalisis, numerosDelTexto, slugTipo, validarAnalisis, variacionPct, type AnalisisIA } from './cierre';

describe('formato de cifras', () => {
  it('enteros, porcentajes, variación y slugs', () => {
    expect(formatearEntero(1150)).toBe('1.150');
    expect(formatearPorcentaje(18)).toBe('+18 %');
    expect(formatearPorcentaje(-5)).toBe('-5 %');
    expect(variacionPct(118, 100)).toBe(18);
    expect(variacionPct(5, 0)).toBeNull();
    expect(slugTipo('Pan normal')).toBe('normal');
    expect(slugTipo('Pan Hamburguesa')).toBe('hamburguesa');
  });
});

describe('números citados (§7.3)', () => {
  it('ignora fechas, horas, años, alias y números de 1 dígito', () => {
    const n = numerosDelTexto('El 22/12/2026 a las 10:30, Cajero #3 vendió Bs 523,40 (+18 %) y 1.150 panes en 2 carros');
    expect(n.map((x) => x.token)).toEqual(['523,40', '18', '1.150']);
  });
});

const cifras = { total_bs: 'Bs 523,40', panes_normal_entregados: '1.150', var_total_vs_promedio_7d: '+18 %', sobrante_normal: '0' };
const base: AnalisisIA = {
  resumen_ejecutivo: 'Vendiste Bs 523,40, un 18 % más que el promedio.',
  hechos: [{ clave: 'total_bs', texto: 'Vendiste Bs 523,40 en total' }],
  analisis: ['Se entregaron 1.150 panes normales.'],
  decisiones_sugeridas: [{ accion: 'Sacar 1 carro más de pan normal los sábados', justificacion: 'Vendiste +18 % vs. el promedio y el sobrante fue 0', claves_usadas: ['var_total_vs_promedio_7d', 'sobrante_normal'], confianza: 'alta' }],
  riesgos_o_alertas: [],
};

describe('validarAnalisis (§7)', () => {
  it('todo coincide → sin discrepancias ("523.40" también vale)', () => {
    expect(validarAnalisis(base, cifras)).toEqual([]);
    expect(validarAnalisis({ ...base, resumen_ejecutivo: 'Total 523.40' }, cifras)).toEqual([]);
  });
  it('número inventado o clave inexistente → discrepancias', () => {
    const malo = { ...base, analisis: ['Vendiste 1.300 panes'], hechos: [{ clave: 'ganancia_bs', texto: 'Ganaste Bs 200' }] };
    const d = validarAnalisis(malo, cifras);
    expect(d.map((x) => x.valor)).toEqual(expect.arrayContaining(['ganancia_bs', '200', '1.300']));
  });
});

describe('leerAnalisis', () => {
  it('acepta texto JSON con ```json, el objeto o { analisis: … }; rechaza formato inválido', () => {
    expect(leerAnalisis('```json\n' + JSON.stringify(base) + '\n```')).toEqual(base);
    expect(leerAnalisis({ analisis: JSON.stringify(base) })).toEqual(base);
    expect(leerAnalisis({ resumen_ejecutivo: 'x' })).toBeNull();
    expect(leerAnalisis('no es json')).toBeNull();
  });
});

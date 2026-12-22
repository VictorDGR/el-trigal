import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { formatearFechaHora, type CierreApi } from '@el-trigal/shared';

const CAFE = '#7b4a1f';
const ETIQUETAS: Record<string, string> = {
  total_bs: 'Total vendido',
  num_ventas: 'N.º de ventas',
  panes_entregados: 'Panes entregados',
  ticket_promedio_bs: 'Ticket promedio',
  efectivo_bs: 'Efectivo',
  qr_bs: 'QR',
  efectivo_pct: 'Efectivo (%)',
  qr_pct: 'QR (%)',
  sobrante_texto: 'Sobrante',
  anulaciones_cantidad: 'Anulaciones',
  anulaciones_bs: 'Monto anulado',
  clientes_nuevos: 'Clientes nuevos',
  promedio_7d_total_bs: 'Promedio 7 días',
  var_total_vs_promedio_7d: 'Vs. promedio 7 días',
  semana_anterior_total_bs: 'Mismo día semana anterior',
  var_total_vs_semana_anterior: 'Vs. semana anterior',
};
const etiqueta = (k: string) => ETIQUETAS[k] ?? k.replace(/_/g, ' ').replace(/\bbs\b/, '(Bs)').replace(/^./, (l) => l.toUpperCase());
const ESTADO: Record<string, string> = { PENDIENTE: 'Pendiente', VALIDADO: 'Validado', REQUIERE_REVISION: 'Requiere revisión', NO_RECIBIDO: 'No recibido' };

/** PDF del cierre (SPEC-014 D1), desde el consolidado y el análisis guardados. Función pura (se prueba sin generar el archivo). */
export function definicionPdfCierre(c: CierreApi): TDocumentDefinitions {
  const cifras = c.consolidado.cifras ?? {};
  const principales = Object.keys(ETIQUETAS).filter((k) => k in cifras);
  const resto = Object.keys(cifras).filter((k) => !(k in ETIQUETAS)).sort();
  const tabla = (claves: string[]): Content => ({
    table: { headerRows: 1, widths: ['*', 'auto'], body: [[{ text: 'Cifra', bold: true, color: 'white', fillColor: CAFE }, { text: 'Valor', bold: true, color: 'white', fillColor: CAFE, alignment: 'right' }], ...claves.map((k) => [etiqueta(k), { text: cifras[k] ?? '', alignment: 'right' as const }])] },
    layout: 'lightHorizontalLines',
    margin: [0, 4, 0, 10],
  });
  const contenido: Content[] = [
    { text: 'Panadería El Trigal', style: 'marca' },
    { text: `Cierre del día ${c.fecha.split('-').reverse().join('/')}`, style: 'titulo' },
    { text: `Versión ${c.version}${c.version > 1 ? ' (reemplaza a la anterior)' : ''}${c.forzado ? ' · Cierre con turnos abiertos' : ''}${c.estado === 'REABIERTO' ? ' · REABIERTO' : ''}`, color: '#444444' },
    { text: `Cerrado: ${formatearFechaHora(c.creadoEn)}${c.creadoPor ? ` por ${c.creadoPor}` : ' (automático)'}`, italics: true, color: '#666666' },
    { text: 'Cifras principales', style: 'seccion' },
    tabla(principales),
  ];
  const a = c.analisis;
  contenido.push({ text: 'Análisis', style: 'seccion' });
  if (!a?.contenido) {
    contenido.push({ text: `Análisis: ${ESTADO[a?.estado ?? 'PENDIENTE']}.`, italics: true });
  } else {
    contenido.push({ text: `Generado por IA · ${ESTADO[a.estado]}`, bold: true, color: a.estado === 'VALIDADO' ? '#4d5a1f' : '#a3341f' });
    if (a.discrepancias.length) contenido.push({ text: `Cifras que no coinciden: ${a.discrepancias.map((d) => d.valor).join(', ')}`, color: '#a3341f', margin: [0, 2, 0, 4] });
    contenido.push(
      { text: 'Resumen ejecutivo', style: 'sub' },
      { text: a.contenido.resumen_ejecutivo },
      { text: 'Hechos', style: 'sub' },
      { ul: a.contenido.hechos.map((h) => h.texto) },
      { text: 'Análisis', style: 'sub' },
      { ul: a.contenido.analisis },
      { text: 'Decisiones sugeridas', style: 'sub' },
      { ul: a.contenido.decisiones_sugeridas.map((d) => `${d.accion} — ${d.justificacion} (confianza ${d.confianza})`) },
      { text: 'Riesgos o alertas', style: 'sub' },
      a.contenido.riesgos_o_alertas.length ? { ul: a.contenido.riesgos_o_alertas } : { text: 'Ninguno.', italics: true },
    );
  }
  contenido.push({ text: 'Todas las cifras', style: 'seccion' }, tabla(resto));
  return {
    pageSize: 'A4',
    pageMargins: [36, 36, 36, 40],
    defaultStyle: { font: 'Roboto', fontSize: 9.5 },
    styles: {
      marca: { fontSize: 16, bold: true, color: CAFE },
      titulo: { fontSize: 13, bold: true, margin: [0, 2, 0, 2] },
      seccion: { fontSize: 11, bold: true, margin: [0, 12, 0, 2], color: CAFE },
      sub: { fontSize: 10, bold: true, margin: [0, 6, 0, 1] },
    },
    footer: (pagina: number, total: number) => ({ text: `Cifras calculadas por el sistema · Página ${pagina} de ${total}`, alignment: 'right', margin: [0, 8, 36, 0], fontSize: 8, color: '#666666' }),
    content: contenido,
  };
}

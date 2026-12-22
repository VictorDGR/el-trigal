import type { Alignment, Content, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces';
import { formatearCelda, formatearFechaHora, type ReporteApi } from '@el-trigal/shared';
import { textoRango } from './reportes.service';

const CAFE = '#7b4a1f';

/** Definición del PDF (función pura: se prueba sin generar el archivo). */
export function definicionPdf(r: ReporteApi): TDocumentDefinitions {
  const ancho = Math.max(...r.secciones.map((s) => s.columnas.length));
  const contenido: Content[] = [
    { text: 'Panadería El Trigal', style: 'marca' },
    { text: r.titulo, style: 'titulo' },
    { text: textoRango(r.desde, r.hasta) },
    { text: `Generado: ${formatearFechaHora(r.generadoEn)}`, italics: true, color: '#666666' },
    ...r.filtros.map((t): Content => ({ text: `Filtro: ${t}`, color: '#444444' })),
  ];
  for (const s of r.secciones) {
    if (r.secciones.length > 1 || s.titulo !== r.titulo) contenido.push({ text: s.titulo, style: 'seccion' });
    const derecha = (tipo: string): Alignment => (tipo === 'dinero' || tipo === 'entero' ? 'right' : 'left');
    const cuerpo: TableCell[][] = [
      s.columnas.map((c) => ({ text: c.titulo, bold: true, color: 'white', fillColor: CAFE, alignment: derecha(c.tipo) })),
      ...s.filas.map((f) => s.columnas.map((c) => ({ text: formatearCelda(f[c.clave] ?? null, c.tipo), alignment: derecha(c.tipo) }))),
    ];
    if (s.totales) {
      cuerpo.push(
        s.columnas.map((c) => {
          const v = s.totales?.[c.clave] ?? null;
          const texto = typeof v === 'string' && c.tipo !== 'texto' && Number.isNaN(Number(v)) ? v : v === null ? '' : formatearCelda(v, c.tipo);
          return { text: texto, bold: true, fillColor: '#f3ead8', alignment: derecha(c.tipo) };
        }),
      );
    }
    if (s.filas.length === 0) contenido.push({ text: 'Sin datos en este rango.', italics: true, margin: [0, 4, 0, 4] });
    else contenido.push({ table: { headerRows: 1, widths: s.columnas.map(() => 'auto'), body: cuerpo }, layout: 'lightHorizontalLines', margin: [0, 4, 0, 10] });
  }
  return {
    pageSize: 'A4',
    pageOrientation: ancho > 6 ? 'landscape' : 'portrait',
    pageMargins: [30, 30, 30, 36],
    defaultStyle: { font: 'Roboto', fontSize: ancho > 8 ? 7.5 : 9 },
    styles: {
      marca: { fontSize: 16, bold: true, color: CAFE },
      titulo: { fontSize: 13, bold: true, margin: [0, 2, 0, 2] },
      seccion: { fontSize: 11, bold: true, margin: [0, 10, 0, 2] },
    },
    footer: (pagina: number, total: number) => ({ text: `Página ${pagina} de ${total}`, alignment: 'right', margin: [0, 8, 30, 0], fontSize: 8, color: '#666666' }),
    content: contenido,
  };
}

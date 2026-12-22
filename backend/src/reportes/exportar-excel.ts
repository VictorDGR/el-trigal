import ExcelJS from 'exceljs';
import { formatearFechaHora, type ReporteApi, type SeccionReporte, type ValorCelda, type ColumnaReporte } from '@el-trigal/shared';
import { textoRango } from './reportes.service';

const FORMATO_BS = '"Bs" #,##0.00';
const FORMATO_ENTERO = '#,##0';

/**
 * Valor de la celda en Excel. Los montos se guardan en centavos enteros y se convierten a Bs
 * SOLO al escribir el archivo, para que Excel/Google Sheets puedan sumarlos (formato Bs #,##0.00).
 */
function valorExcel(v: ValorCelda, col: ColumnaReporte): string | number | null {
  if (v === null || v === '') return null;
  if (typeof v === 'string' && col.tipo !== 'texto' && col.tipo !== 'fecha' && col.tipo !== 'fechaHora' && Number.isNaN(Number(v))) return v; // etiqueta "Total"
  switch (col.tipo) {
    case 'dinero':
      return Number(v) / 100;
    case 'entero':
      return Number(v);
    case 'fecha': {
      const [a, m, d] = String(v).split('-');
      return d && m && a ? `${d}/${m}/${a}` : String(v);
    }
    case 'fechaHora':
      return /^\d{4}-\d{2}-\d{2}T/.test(String(v)) ? formatearFechaHora(String(v)) : String(v);
    default:
      return String(v);
  }
}

function nombreHoja(titulo: string, usados: Set<string>): string {
  const base = titulo.replace(/[\\/?*[\]:]/g, '-').slice(0, 28);
  let nombre = base;
  for (let i = 2; usados.has(nombre); i++) nombre = `${base.slice(0, 25)} ${i}`;
  usados.add(nombre);
  return nombre;
}

function agregarHoja(libro: ExcelJS.Workbook, r: ReporteApi, s: SeccionReporte, usados: Set<string>): void {
  const hoja = libro.addWorksheet(nombreHoja(s.titulo, usados));
  const n = Math.max(s.columnas.length, 1);
  const encabezado = [
    ['Panadería El Trigal', { bold: true, size: 14 }],
    [r.titulo + (s.titulo !== r.titulo ? ` — ${s.titulo}` : ''), { bold: true, size: 12 }],
    [textoRango(r.desde, r.hasta), {}],
    [`Generado: ${formatearFechaHora(r.generadoEn)}`, { italic: true }],
    ...r.filtros.map((t) => [`Filtro: ${t}`, {}] as const),
  ] as const;
  for (const [texto, fuente] of encabezado) {
    const fila = hoja.addRow([texto]);
    fila.font = fuente;
    hoja.mergeCells(fila.number, 1, fila.number, n);
  }
  hoja.addRow([]);

  const filaTitulos = hoja.addRow(s.columnas.map((c) => c.titulo));
  filaTitulos.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  filaTitulos.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF7B4A1F' } };
    c.alignment = { vertical: 'middle', wrapText: true };
  });

  const escribir = (fila: Record<string, ValorCelda>, negrita: boolean) => {
    const f = hoja.addRow(s.columnas.map((c) => valorExcel(fila[c.clave] ?? null, c)));
    s.columnas.forEach((c, i) => {
      const celda = f.getCell(i + 1);
      if (c.tipo === 'dinero') celda.numFmt = FORMATO_BS;
      if (c.tipo === 'entero') celda.numFmt = FORMATO_ENTERO;
    });
    if (negrita) f.font = { bold: true };
  };
  s.filas.forEach((fila) => escribir(fila, false));
  if (s.totales) escribir(s.totales, true);
  if (s.filas.length === 0) hoja.addRow(['Sin datos en este rango.']);

  s.columnas.forEach((c, i) => {
    const largo = Math.max(c.titulo.length, ...s.filas.map((f) => String(valorExcel(f[c.clave] ?? null, c) ?? '').length));
    hoja.getColumn(i + 1).width = Math.min(Math.max(largo + 2, c.tipo === 'dinero' ? 14 : 8), 40);
  });
  hoja.views = [{ state: 'frozen', ySplit: filaTitulos.number }];
}

export async function reporteAExcel(r: ReporteApi): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Panadería El Trigal';
  libro.created = new Date(r.generadoEn);
  const usados = new Set<string>();
  for (const s of r.secciones) agregarHoja(libro, r, s, usados);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

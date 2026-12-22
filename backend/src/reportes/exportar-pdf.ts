import { dirname, join } from 'node:path';
import pdfmake from 'pdfmake';
import type { ReporteApi } from '@el-trigal/shared';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { definicionPdf } from './definicion-pdf';

// Fuente Roboto incluida en el paquete pdfmake: no se descarga nada de internet.
const CARPETA_FUENTES = join(dirname(require.resolve('pdfmake/package.json')), 'build', 'fonts', 'Roboto');
pdfmake.setFonts({
  Roboto: {
    normal: join(CARPETA_FUENTES, 'Roboto-Regular.ttf'),
    bold: join(CARPETA_FUENTES, 'Roboto-Medium.ttf'),
    italics: join(CARPETA_FUENTES, 'Roboto-Italic.ttf'),
    bolditalics: join(CARPETA_FUENTES, 'Roboto-MediumItalic.ttf'),
  },
});
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((ruta: string) => ruta.startsWith(CARPETA_FUENTES));

export async function reporteAPdf(r: ReporteApi): Promise<Buffer> {
  return definicionAPdf(definicionPdf(r));
}

/** Cualquier definición a PDF, en memoria (E2: nada en disco). */
export async function definicionAPdf(d: TDocumentDefinitions): Promise<Buffer> {
  return pdfmake.createPdf(d).getBuffer();
}

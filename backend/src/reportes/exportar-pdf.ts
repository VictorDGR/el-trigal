import type { ReporteApi } from '@el-trigal/shared';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { definicionPdf } from './definicion-pdf';

/**
 * PDF en el backend con la versión EMPAQUETADA de pdfmake (SPEC-016):
 * - En Vercel, Node arranca con --no-experimental-require-module y el pdfmake de Node no carga
 *   (pdfkit hace require() de fontkit 3, que es solo ESM). La versión empaquetada ya trae pdfkit y
 *   fontkit compilados.
 * - Las fuentes Roboto vienen dentro de vfs_fonts.js: no se lee nada del disco ni de internet (E2).
 */
interface PdfMakeEmpaquetado {
  createPdf(d: TDocumentDefinitions): { getBuffer(): Promise<Uint8Array | Buffer> };
  addVirtualFileSystem?: (vfs: Record<string, string>) => void;
  vfs?: Record<string, string>;
  setUrlAccessPolicy?: (politica: (url: string) => boolean) => void;
}
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfMake = require('pdfmake/build/pdfmake.js') as PdfMakeEmpaquetado;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const vfs = require('pdfmake/build/vfs_fonts.js') as Record<string, string>;
if (pdfMake.addVirtualFileSystem) pdfMake.addVirtualFileSystem(vfs);
else pdfMake.vfs = vfs;
pdfMake.setUrlAccessPolicy?.(() => false); // nunca descarga imágenes ni fuentes de internet

export async function reporteAPdf(r: ReporteApi): Promise<Buffer> {
  return definicionAPdf(definicionPdf(r));
}

/** Cualquier definición a PDF, en memoria (E2: nada en disco). */
export async function definicionAPdf(d: TDocumentDefinitions): Promise<Buffer> {
  return Buffer.from(await pdfMake.createPdf(d).getBuffer());
}

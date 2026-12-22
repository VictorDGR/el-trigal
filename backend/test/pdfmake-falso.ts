/**
 * Sustituto de pdfmake SOLO para Jest: su dependencia fontkit 3 es ESM y Jest (Node 22) no puede cargarla.
 * La definición del PDF se prueba con definicionPdf(); el archivo real se verifica contra el servidor.
 */
const pdfmakeFalso = {
  setFonts: () => undefined,
  setUrlAccessPolicy: () => undefined,
  setLocalAccessPolicy: () => undefined,
  createPdf: () => ({ getBuffer: async () => Buffer.from('%PDF-1.7 sustituto de pruebas') }),
};
export default pdfmakeFalso;

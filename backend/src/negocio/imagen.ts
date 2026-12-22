/**
 * Lee formato y medidas de una imagen desde sus bytes (SPEC-010 §3.3), sin librerías.
 * Solo WebP y JPEG: el navegador del admin convierte y comprime antes de subir.
 */
export interface DatosImagen {
  mime: 'image/webp' | 'image/jpeg';
  ancho: number;
  alto: number;
}

export function leerImagen(b: Buffer): DatosImagen | null {
  if (b.length >= 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return leerWebp(b);
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return leerJpeg(b);
  return null;
}

function leerWebp(b: Buffer): DatosImagen | null {
  const tipo = b.toString('ascii', 12, 16);
  if (tipo === 'VP8X') {
    return { mime: 'image/webp', ancho: 1 + b.readUIntLE(24, 3), alto: 1 + b.readUIntLE(27, 3) };
  }
  if (tipo === 'VP8 ') {
    // Marco con firma 9d 01 2a en el byte 23
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return { mime: 'image/webp', ancho: b.readUInt16LE(26) & 0x3fff, alto: b.readUInt16LE(28) & 0x3fff };
  }
  if (tipo === 'VP8L') {
    if (b[20] !== 0x2f) return null;
    const [b0, b1, b2, b3] = [b[21]!, b[22]!, b[23]!, b[24]!];
    return { mime: 'image/webp', ancho: 1 + (((b1 & 0x3f) << 8) | b0), alto: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)) };
  }
  return null;
}

function leerJpeg(b: Buffer): DatosImagen | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marca = b[i + 1]!;
    if (marca === 0xd8 || marca === 0x01 || (marca >= 0xd0 && marca <= 0xd7)) {
      i += 2;
      continue;
    }
    const largo = b.readUInt16BE(i + 2);
    // SOF0..SOF15, salvo DHT (C4), JPG (C8) y DAC (CC)
    if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc) {
      return { mime: 'image/jpeg', alto: b.readUInt16BE(i + 5), ancho: b.readUInt16BE(i + 7) };
    }
    i += 2 + largo;
  }
  return null;
}

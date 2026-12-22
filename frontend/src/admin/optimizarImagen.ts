/**
 * Redimensiona y comprime una foto EN EL NAVEGADOR antes de subirla (SPEC-010 §3.3, P3):
 * 1600 px como máximo de lado y unos 300 KB, en WebP (o JPEG si el navegador no exporta WebP).
 * Sin librerías: canvas.toBlob. De paso se borran los datos EXIF (p. ej. la ubicación GPS).
 */
export const LADO_MAXIMO = 1600;
export const OBJETIVO_BYTES = 300 * 1024;
const CALIDADES = [0.82, 0.74, 0.66, 0.58, 0.5];

/** Medidas escaladas para que el lado mayor no pase de `max` (nunca agranda). */
export function medidasEscaladas(ancho: number, alto: number, max = LADO_MAXIMO): { ancho: number; alto: number } {
  const escala = Math.min(1, max / Math.max(ancho, alto));
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}

export interface ImagenOptimizada {
  blob: Blob;
  ancho: number;
  alto: number;
}

function aBlob(lienzo: HTMLCanvasElement, tipo: string, calidad: number): Promise<Blob | null> {
  return new Promise((r) => lienzo.toBlob(r, tipo, calidad));
}

export async function optimizarImagen(archivo: File): Promise<ImagenOptimizada> {
  if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) throw new Error('Formato no permitido: usa JPG, PNG o WebP');
  const bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('No se pudo leer la foto. Prueba con otra.');
  });
  try {
    let { ancho, alto } = medidasEscaladas(bitmap.width, bitmap.height);
    for (let intento = 0; intento < 6; intento++) {
      const lienzo = document.createElement('canvas');
      lienzo.width = ancho;
      lienzo.height = alto;
      const g = lienzo.getContext('2d');
      if (!g) throw new Error('Tu navegador no puede optimizar fotos');
      g.imageSmoothingQuality = 'high';
      g.drawImage(bitmap, 0, 0, ancho, alto);
      let ultimo: Blob | null = null;
      for (const calidad of CALIDADES) {
        let blob = await aBlob(lienzo, 'image/webp', calidad);
        if (!blob || blob.type !== 'image/webp') {
          // Sin WebP: JPEG sobre fondo crema (JPEG no tiene transparencia).
          g.globalCompositeOperation = 'destination-over';
          g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--color-fondo').trim() || 'white';
          g.fillRect(0, 0, ancho, alto);
          g.globalCompositeOperation = 'source-over';
          blob = await aBlob(lienzo, 'image/jpeg', calidad);
        }
        if (!blob) throw new Error('No se pudo optimizar la foto');
        ultimo = blob;
        if (blob.size <= OBJETIVO_BYTES) return { blob, ancho, alto };
      }
      if (ultimo && ultimo.size <= OBJETIVO_BYTES * 1.15) return { blob: ultimo, ancho, alto };
      ({ ancho, alto } = { ancho: Math.round(ancho * 0.85), alto: Math.round(alto * 0.85) });
    }
    throw new Error('La foto es demasiado pesada incluso optimizada. Prueba con otra.');
  } finally {
    bitmap.close();
  }
}

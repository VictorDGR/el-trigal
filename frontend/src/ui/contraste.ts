/**
 * Contraste WCAG 2.2 para colores OKLCH (SPEC-008 §2.1 y §8).
 * oklch → OKLab → sRGB lineal → luminancia relativa → razón de contraste.
 */
export function oklchALuminancia(L: number, C: number, hGrados: number): number {
  const h = (hGrados * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const recortar = (x: number) => Math.min(1, Math.max(0, x));
  const R = recortar(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const G = recortar(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const B = recortar(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

/** "oklch(45% 0.09 55)" → luminancia relativa */
export function luminanciaDeTexto(valor: string): number {
  const m = /oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)/.exec(valor);
  if (!m) throw new Error(`Color no soportado: ${valor}`);
  return oklchALuminancia(Number(m[1]) / 100, Number(m[2]), Number(m[3]));
}

export function razonContraste(a: string, b: string): number {
  const [l1, l2] = [luminanciaDeTexto(a), luminanciaDeTexto(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

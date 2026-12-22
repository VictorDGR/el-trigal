/** Dinero en centavos enteros (Constitución §4.1). Sin decimales en ningún cálculo. */

/** Máximo aceptado en un monto de caja: 1.000.000 Bs (cabe holgado en Int de PostgreSQL). */
export const MONTO_MAXIMO_CENTAVOS = 100_000_000;

function separarMiles(entero: number): string {
  return String(entero).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 8000 → "Bs 80,00"; 125050 → "Bs 1.250,50"; -350 → "-Bs 3,50". */
export function formatearBs(centavos: number): string {
  const signo = centavos < 0 ? '-' : '';
  const abs = Math.abs(centavos);
  const bolivianos = (abs - (abs % 100)) / 100;
  const resto = String(abs % 100).padStart(2, '0');
  return `${signo}Bs ${separarMiles(bolivianos)},${resto}`;
}

/**
 * Convierte lo que escribe el usuario en bolivianos a centavos, leyendo el texto (sin float).
 * Acepta "150", "150,5", "150,50", "150.50", "1.250,50" (punto con 3 cifras = miles). Devuelve null si no es válido.
 */
export function parsearBs(texto: string): number | null {
  const limpio = texto.trim().replace(/\s/g, '');
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:[.,](\d{1,2}))?$/.exec(limpio);
  if (!m) return null;
  const entero = Number((m[1] ?? '0').replace(/\./g, ''));
  const decimales = Number((m[2] ?? '0').padEnd(2, '0'));
  const centavos = entero * 100 + decimales;
  return Number.isSafeInteger(centavos) && centavos <= MONTO_MAXIMO_CENTAVOS ? centavos : null;
}

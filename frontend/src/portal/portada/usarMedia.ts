import { useEffect, useState } from 'react';

/** true mientras se cumpla la media query (p. ej. prefers-reduced-motion). */
export function usarMedia(consulta: string): boolean {
  const [cumple, setCumple] = useState(() => typeof window !== 'undefined' && window.matchMedia(consulta).matches);
  useEffect(() => {
    const m = window.matchMedia(consulta);
    const alCambiar = () => setCumple(m.matches);
    alCambiar();
    m.addEventListener('change', alCambiar);
    return () => m.removeEventListener('change', alCambiar);
  }, [consulta]);
  return cumple;
}

export const MOVIMIENTO_REDUCIDO = '(prefers-reduced-motion: reduce)';
export const PUNTERO_FINO = '(hover: hover) and (pointer: fine)';

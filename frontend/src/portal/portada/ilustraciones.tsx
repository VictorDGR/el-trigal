/**
 * Ilustraciones SVG originales de la portada (SPEC-010 §3.4). Colores: tokens --color-pan-*.
 * Sin imágenes de internet.
 */

import { useId } from 'react';

type P = { className?: string };

/** id único y válido para gradientes (puede haber varias ilustraciones iguales en la página). */
function useIdSvg(): string {
  return 'g' + useId().replace(/[^a-zA-Z0-9]/g, '');
}

/** Pan normal: redondo, dorado, con un corte arriba y harina espolvoreada. */
export function SvgPanNormal({ className }: P) {
  const id = useIdSvg();
  return (
    <svg viewBox="0 0 240 190" className={className} role="img" aria-label="Pan normal recién horneado">
      <defs>
        <radialGradient id={`${id}c`} cx="42%" cy="32%" r="75%">
          <stop offset="0%" stopColor="var(--color-pan-claro)" />
          <stop offset="45%" stopColor="var(--color-pan)" />
          <stop offset="85%" stopColor="var(--color-pan-tostado)" />
          <stop offset="100%" stopColor="var(--color-pan-oscuro)" />
        </radialGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-pan-tostado)" />
          <stop offset="100%" stopColor="var(--color-pan-oscuro)" />
        </linearGradient>
      </defs>
      {/* base */}
      <path d="M26 128c0 22 42 40 94 40s94-18 94-40c0-6-4-10-10-12H36c-6 2-10 6-10 12Z" fill={`url(#${id}b)`} />
      {/* cuerpo abombado */}
      <path d="M22 122C18 70 64 26 120 26s102 44 98 96c-1 14-44 26-98 26S23 136 22 122Z" fill={`url(#${id}c)`} />
      {/* corte (greña) */}
      <path d="M70 70c18-14 40-20 62-18 14 1 27 6 38 14" fill="none" stroke="var(--color-pan-oscuro)" strokeWidth="9" strokeLinecap="round" opacity="0.55" />
      <path d="M72 66c18-13 39-18 60-16 13 1 25 5 35 12" fill="none" stroke="var(--color-pan-claro)" strokeWidth="4" strokeLinecap="round" opacity="0.9" />
      {/* brillo */}
      <ellipse cx="88" cy="56" rx="26" ry="10" fill="var(--color-harina)" opacity="0.35" transform="rotate(-18 88 56)" />
      {/* harina */}
      {[
        [58, 92, 2.2],
        [74, 104, 1.6],
        [150, 92, 2],
        [168, 108, 1.5],
        [120, 98, 1.8],
        [100, 112, 1.3],
        [182, 86, 1.4],
      ].map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill="var(--color-harina)" opacity="0.75" />
      ))}
    </svg>
  );
}

/** Pan de hamburguesa: más ancho y bajo, brillante, con sésamo. */
export function SvgPanHamburguesa({ className }: P) {
  const sesamos: [number, number, number][] = [
    [80, 66, -30], [104, 54, 10], [130, 52, -15], [156, 60, 25], [176, 76, -10],
    [62, 86, 20], [94, 80, -5], [122, 74, 30], [148, 82, -25], [170, 96, 15],
    [76, 104, -20], [108, 98, 15], [138, 100, -10], [160, 112, 30],
  ];
  const id = useIdSvg();
  return (
    <svg viewBox="0 0 240 190" className={className} role="img" aria-label="Pan de hamburguesa con sésamo">
      <defs>
        <radialGradient id={`${id}c`} cx="45%" cy="28%" r="80%">
          <stop offset="0%" stopColor="var(--color-pan-claro)" />
          <stop offset="40%" stopColor="var(--color-pan)" />
          <stop offset="90%" stopColor="var(--color-pan-tostado)" />
          <stop offset="100%" stopColor="var(--color-pan-oscuro)" />
        </radialGradient>
      </defs>
      {/* base clara (miga) */}
      <path d="M24 134c0 16 43 30 96 30s96-14 96-30v-8H24Z" fill="var(--color-pan-claro)" />
      <path d="M24 134c0 16 43 30 96 30s96-14 96-30" fill="none" stroke="var(--color-pan-tostado)" strokeWidth="4" opacity="0.6" />
      {/* domo */}
      <path d="M18 128C16 80 62 38 120 38s104 42 102 90c0 8-46 16-102 16S18 136 18 128Z" fill={`url(#${id}c)`} />
      {/* brillo */}
      <ellipse cx="92" cy="62" rx="34" ry="11" fill="var(--color-harina)" opacity="0.4" transform="rotate(-12 92 62)" />
      {sesamos.map(([x, y, rot], i) => (
        <ellipse key={i} cx={x} cy={y} rx="4.2" ry="2.2" fill="var(--color-sesamo)" stroke="var(--color-pan-tostado)" strokeWidth="0.6" transform={`rotate(${rot} ${x} ${y})`} />
      ))}
    </svg>
  );
}

/** Grano de trigo (partícula). */
export function SvgGrano({ className }: P) {
  return (
    <svg viewBox="0 0 20 32" className={className} aria-hidden="true">
      <ellipse cx="10" cy="16" rx="7" ry="13" fill="var(--color-pan)" />
      <path d="M10 5v22" stroke="var(--color-pan-tostado)" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx="7.5" cy="12" rx="2" ry="5" fill="var(--color-pan-claro)" opacity="0.7" />
    </svg>
  );
}

/** Miga irregular (partícula). */
export function SvgMiga({ className }: P) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
      <path d="M4 9l4-5 7 2 2 6-5 5-6-1Z" fill="var(--color-pan-tostado)" />
      <path d="M7 8l3-2 3 2-1 3-3 1Z" fill="var(--color-pan-claro)" opacity="0.8" />
    </svg>
  );
}

/** Espiga grande decorativa (fondo del hero). */
export function SvgEspigaGrande({ className }: P) {
  return (
    <svg viewBox="0 0 64 200" className={className} aria-hidden="true">
      <path d="M32 196V40" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const y = 150 - i * 22;
        return (
          <g key={i} fill="currentColor">
            <ellipse cx="22" cy={y} rx="7" ry="15" transform={`rotate(-30 22 ${y})`} />
            <ellipse cx="42" cy={y - 8} rx="7" ry="15" transform={`rotate(30 42 ${y - 8})`} />
          </g>
        );
      })}
      <ellipse cx="32" cy="22" rx="6.5" ry="15" fill="currentColor" />
    </svg>
  );
}

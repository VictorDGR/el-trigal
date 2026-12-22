import type { HTMLAttributes } from 'react';
import { cx, variantes } from './cx';

export const clasesTarjeta = variantes(
  'rounded-ds-lg bg-superficie',
  {
    variante: {
      normal: 'border border-borde shadow-ds-sm',
      resaltada: 'border-2 border-acento shadow-ds-sm',
      hundida: 'bg-superficie-hundida',
    },
    relleno: { no: '', sm: 'p-3', md: 'p-4 sm:p-5' },
  },
  { variante: 'normal', relleno: 'md' },
);

export function Tarjeta({
  variante,
  relleno,
  className,
  ...resto
}: HTMLAttributes<HTMLDivElement> & { variante?: 'normal' | 'resaltada' | 'hundida'; relleno?: 'no' | 'sm' | 'md' }) {
  return <div className={cx(clasesTarjeta({ variante, relleno }), className)} {...resto} />;
}

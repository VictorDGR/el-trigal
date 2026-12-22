import type { ReactNode } from 'react';
import { cx, variantes } from './cx';

const clases = variantes(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap',
  {
    tono: {
      neutro: 'bg-superficie-hundida text-texto-suave',
      exito: 'bg-exito-suave text-exito',
      aviso: 'bg-aviso-suave text-aviso',
      peligro: 'bg-peligro-suave text-peligro',
      acento: 'bg-acento-suave text-sobre-acento',
    },
  },
  { tono: 'neutro' },
);

export function Badge({ tono, icono, children, className }: { tono?: 'neutro' | 'exito' | 'aviso' | 'peligro' | 'acento'; icono?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={cx(clases({ tono }), className)}>
      {icono}
      {children}
    </span>
  );
}

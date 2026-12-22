import type { ReactNode } from 'react';
import { cx } from '../ui/cx';
import { IconoCheck } from '../ui/iconos';

type Tipo = 'error' | 'exito' | 'info' | 'aviso';

const ESTILOS: Record<Tipo, string> = {
  error: 'border-peligro/30 bg-peligro-suave text-peligro',
  exito: 'border-exito/30 bg-exito-suave text-exito',
  info: 'border-borde bg-superficie text-texto',
  aviso: 'border-aviso/30 bg-aviso-suave text-aviso',
};

/** Mensaje en línea. El estado se indica también con ícono, no solo con color (SPEC-008 §2.1). */
export function Aviso({ tipo, children }: { tipo: Tipo; children: ReactNode }) {
  return (
    <div
      role={tipo === 'error' ? 'alert' : 'status'}
      className={cx('animate-aparecer flex items-start gap-2 rounded-ds-md border px-4 py-3 text-base font-medium', ESTILOS[tipo], tipo === 'error' && 'animate-sacudir')}
    >
      <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold">
        {tipo === 'exito' ? <IconoCheck className="h-5 w-5" /> : tipo === 'info' ? 'i' : '!'}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

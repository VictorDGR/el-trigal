import type { ReactNode } from 'react';
import { Espiga } from '../componentes/Espiga';

/** Lista sin datos: ilustración + título + texto + acción opcional (SPEC-008 §3). */
export function EstadoVacio({ titulo, texto, accion, icono }: { titulo: string; texto?: string; accion?: ReactNode; icono?: ReactNode }) {
  return (
    <div className="animate-aparecer flex flex-col items-center gap-2 rounded-ds-lg border border-dashed border-borde-control/50 bg-superficie px-6 py-10 text-center">
      <span className="mb-1 flex h-14 w-14 items-center justify-center rounded-full bg-acento-suave text-primario">{icono ?? <Espiga className="h-8 w-8" />}</span>
      <p className="text-lg font-semibold">{titulo}</p>
      {texto && <p className="max-w-sm text-base text-texto-suave">{texto}</p>}
      {accion && <div className="mt-2">{accion}</div>}
    </div>
  );
}

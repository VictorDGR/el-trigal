import type { ReactNode } from 'react';

/** Clases de campo de texto/número/fecha/select (SPEC-008 §2.5): borde de control ≥ 3:1. */
export const clasesEntrada =
  'min-h-12 w-full rounded-ds-md border-2 border-borde-control bg-superficie px-4 text-lg text-texto outline-none transition-colors duration-150 placeholder:text-texto-suave/60 focus:border-primario aria-[invalid=true]:border-peligro';

/** Etiqueta + control + ayuda/error. */
export function Campo({ etiqueta, children, ayuda, error }: { etiqueta: string; children: ReactNode; ayuda?: string; error?: string | null }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-texto">{etiqueta}</span>
      {children}
      {error ? <span className="text-sm font-medium text-peligro">{error}</span> : ayuda ? <span className="text-sm text-texto-suave">{ayuda}</span> : null}
    </label>
  );
}

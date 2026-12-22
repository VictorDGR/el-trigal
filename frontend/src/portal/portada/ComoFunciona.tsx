import type { ReactNode } from 'react';
import { IconoCelular, IconoLlama, IconoPanNormal } from '../../ui/iconos';

const PASOS: { titulo: string; texto: string; icono: ReactNode }[] = [
  { titulo: 'Elige tu pan', texto: 'Pan normal o de hamburguesa, y cuántos quieres.', icono: <IconoPanNormal className="h-8 w-8" /> },
  { titulo: 'Reserva', texto: 'Desde tu celular, en un minuto.', icono: <IconoCelular className="h-8 w-8" /> },
  { titulo: 'Recógelo calientito', texto: 'La cajera confirma que tu pan está listo, para que no vengas en vano.', icono: <IconoLlama className="h-8 w-8" /> },
];

/** Cómo funciona (SPEC-010 §6.2, punto 6). */
export function ComoFunciona() {
  return (
    <section aria-labelledby="titulo-como" className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
      <div className="mb-10 flex flex-col gap-2 text-center">
        <p className="text-sm font-bold tracking-[0.14em] text-acento-texto uppercase">Así de fácil</p>
        <h2 id="titulo-como" className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          Cómo funciona
        </h2>
      </div>
      <ol className="relative grid gap-8 md:grid-cols-3 md:gap-6">
        <div aria-hidden="true" className="absolute top-8 right-[16%] left-[16%] hidden border-t-2 border-dashed border-acento md:block" />
        {PASOS.map((p, i) => (
          <li key={p.titulo} className="relative flex flex-col items-center gap-3 text-center">
            <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-primario text-sobre-primario shadow-ds-md">
              {p.icono}
              <span className="absolute -top-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-acento text-sm font-extrabold text-sobre-acento">{i + 1}</span>
            </span>
            <h3 className="text-xl font-bold">{p.titulo}</h3>
            <p className="max-w-xs text-base text-texto-suave">{p.texto}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

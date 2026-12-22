import type { ReactNode } from 'react';
import { cx } from './cx';
import { IconoCheck } from './iconos';

interface Opcion<T> {
  valor: T;
  texto: ReactNode;
  etiquetaAccesible?: string;
}

/**
 * Selector segmentado (2–4 opciones). El indicador se desliza a la opción elegida en 200 ms (SPEC-008 §4);
 * el contenido cambia al instante.
 */
export function SelectorSegmentado<T extends string>({
  opciones,
  valor,
  onCambiar,
  etiqueta,
  tamano = 'md',
}: {
  opciones: Opcion<T>[];
  valor: T | null;
  onCambiar: (v: T) => void;
  etiqueta: string;
  tamano?: 'md' | 'lg';
}) {
  const indice = opciones.findIndex((o) => o.valor === valor);
  return (
    <div role="radiogroup" aria-label={etiqueta} className="relative grid rounded-ds-md bg-superficie-hundida p-1" style={{ gridTemplateColumns: `repeat(${opciones.length}, minmax(0, 1fr))` }}>
      {indice >= 0 && (
        <span
          aria-hidden="true"
          className="ds-mueve absolute inset-y-1 left-1 rounded-[0.6rem] bg-primario shadow-ds-sm transition-transform duration-200 ease-mover"
          style={{ width: `calc((100% - 0.5rem) / ${opciones.length})`, transform: `translateX(${indice * 100}%)` }}
        />
      )}
      {opciones.map((o) => {
        const activo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={activo}
            aria-label={o.etiquetaAccesible}
            onClick={() => onCambiar(o.valor)}
            className={cx(
              'relative z-10 flex items-center justify-center gap-2 rounded-[0.6rem] px-2 font-semibold transition-colors duration-200',
              tamano === 'lg' ? 'min-h-14 text-lg' : 'min-h-12 text-base',
              activo ? 'text-sobre-primario' : 'text-texto hover:text-primario',
            )}
          >
            {o.texto}
          </button>
        );
      })}
    </div>
  );
}

interface OpcionTarjeta<T> {
  valor: T;
  titulo: string;
  subtitulo?: string;
  icono?: ReactNode;
}

/** Selector de tarjetas grandes (tipo de pan). Seleccionado: fondo acento suave + borde dorado + ✓ (no solo color). */
export function SelectorTarjetas<T extends string | number>({
  opciones,
  valor,
  onCambiar,
  etiqueta,
}: {
  opciones: OpcionTarjeta<T>[];
  valor: T | null;
  onCambiar: (v: T) => void;
  etiqueta: string;
}) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${opciones.length}, minmax(0, 1fr))` }}>
      {opciones.map((o) => {
        const activo = o.valor === valor;
        return (
          <button
            key={String(o.valor)}
            type="button"
            role="radio"
            aria-checked={activo}
            onClick={() => onCambiar(o.valor)}
            className={cx(
              'ds-mueve relative flex min-h-20 flex-col items-center justify-center gap-0.5 rounded-ds-lg border-2 px-1.5 py-2 text-center transition-[transform,background-color,border-color,box-shadow] duration-160 ease-presion hover:-translate-y-0.5 hover:shadow-ds-md active:translate-y-0 active:scale-[0.97] active:duration-0',
              activo ? 'border-acento bg-acento-suave text-sobre-acento shadow-ds-sm' : 'border-borde bg-superficie text-texto hover:border-borde-control',
            )}
          >
            {activo && (
              <span className="animate-pop absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-acento text-sobre-acento">
                <IconoCheck className="h-3.5 w-3.5" />
              </span>
            )}
            <span className={activo ? 'text-primario' : 'text-texto-suave'}>{o.icono}</span>
            <span className="w-full text-base leading-tight font-bold hyphens-manual" lang="es">
              {o.titulo}
            </span>
            {o.subtitulo && <span className="text-sm text-texto-suave tabular-nums">{o.subtitulo}</span>}
          </button>
        );
      })}
    </div>
  );
}

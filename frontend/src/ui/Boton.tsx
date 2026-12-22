import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cx, variantes } from './cx';

/** Clases de botón (también para <Link> con aspecto de botón). SPEC-008 §2.5 y §4. */
export const clasesBoton = variantes(
  // :active a 0 ms y vuelta en 160 ms; ds-mueve = sin escala con movimiento reducido
  'ds-mueve inline-flex select-none items-center justify-center gap-2 font-semibold whitespace-nowrap transition-[transform,background-color,color,border-color,box-shadow] duration-160 ease-presion active:scale-[0.97] active:duration-0 disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100',
  {
    variante: {
      primario: 'bg-primario text-sobre-primario shadow-ds-sm hover:bg-primario-hover active:bg-primario-presionado',
      secundario: 'border-2 border-borde-control bg-superficie text-texto hover:bg-superficie-hundida',
      fantasma: 'text-texto hover:bg-superficie-hundida',
      peligro: 'bg-peligro text-sobre-primario shadow-ds-sm hover:brightness-95',
      exito: 'bg-exito text-sobre-primario shadow-ds-sm',
    },
    tamano: {
      md: 'min-h-12 rounded-ds-md px-4 text-base',
      lg: 'min-h-14 rounded-ds-md px-5 text-lg',
      xl: 'min-h-16 rounded-ds-lg px-6 text-2xl font-bold',
    },
    ancho: { auto: '', completo: 'w-full' },
  },
  { variante: 'primario', tamano: 'md', ancho: 'auto' },
);

export interface BotonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: 'primario' | 'secundario' | 'fantasma' | 'peligro' | 'exito';
  tamano?: 'md' | 'lg' | 'xl';
  anchoCompleto?: boolean;
  icono?: ReactNode;
}

export const Boton = forwardRef<HTMLButtonElement, BotonProps>(function Boton(
  { variante, tamano, anchoCompleto, icono, className, children, type = 'button', ...resto },
  ref,
) {
  return (
    <button ref={ref} type={type} className={cx(clasesBoton({ variante, tamano, ancho: anchoCompleto ? 'completo' : 'auto' }), className)} {...resto}>
      {icono}
      {children}
    </button>
  );
});

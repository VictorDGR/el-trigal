import { useEffect } from 'react';
import { cx } from '../ui/cx';
import { IconoBorrar } from '../ui/iconos';
import { agregarDigito, borrarDigito, PIN_MAXIMO, PIN_MINIMO, pinListo } from './pin';
import { BotonOro } from './noche';

interface Props {
  pin: string;
  onCambiar: (pin: string) => void;
  onEntrar: () => void;
  ocupado: boolean;
  /** Cambia con cada PIN incorrecto: las casillas tiemblan una vez. */
  errores: number;
}

const TECLA =
  'ds-mueve flex min-h-16 items-center justify-center rounded-ds-md border border-noche-control/70 bg-noche-elevada/80 text-2xl font-semibold text-noche-texto select-none ' +
  'transition-[transform,background-color,border-color] duration-150 ease-presion hover:border-oro/70 active:scale-[0.94] active:border-oro active:bg-oro/20 active:duration-0 disabled:opacity-50';

/**
 * SPEC-008 Etapa C: casillas del PIN (4 a 6), teclado con Borrar y ⌫, y "Entrar a caja" dorado.
 * En PC también funciona con el teclado físico: números, Retroceso y Enter.
 */
export function TecladoPin({ pin, onCambiar, onEntrar, ocupado, errores }: Props) {
  useEffect(() => {
    function alPresionar(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || ocupado) return;
      if (/^\d$/.test(e.key)) onCambiar(agregarDigito(pin, e.key));
      else if (e.key === 'Backspace') onCambiar(borrarDigito(pin));
      else if (e.key === 'Enter' && pinListo(pin)) onEntrar();
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', alPresionar);
    return () => window.removeEventListener('keydown', alPresionar);
  }, [pin, onCambiar, onEntrar, ocupado]);

  // Se ven 4 casillas; la 5.ª y la 6.ª aparecen al escribir (el PIN no tiene largo fijo).
  const casillas = Math.min(PIN_MAXIMO, Math.max(PIN_MINIMO, pin.length + (pin.length >= PIN_MINIMO && pin.length < PIN_MAXIMO ? 1 : 0)));

  return (
    <div className="flex w-full max-w-xs flex-col items-center gap-4">
      <div key={errores} className={cx('flex gap-2', errores > 0 && 'animate-sacudir')} role="status" aria-label={`${pin.length} dígitos escritos`} data-prueba="puntos-pin">
        {Array.from({ length: casillas }, (_, i) => {
          const lleno = i < pin.length;
          return (
            <span
              key={i}
              data-lleno={lleno || undefined}
              className={cx(
                'flex h-12 w-10 items-center justify-center rounded-ds-md border transition-colors duration-150',
                lleno ? 'border-oro/80 bg-noche-elevada' : 'border-noche-control/60 bg-noche-elevada/50',
                errores > 0 && pin.length === 0 && 'border-noche-peligro/70',
              )}
            >
              <span key={`${i}-${lleno}`} className={cx('h-3 w-3 rounded-full', lleno ? 'animate-pop bg-oro' : 'bg-noche-texto-suave/40')} />
            </span>
          );
        })}
      </div>
      <p className="text-xs font-semibold tracking-[0.2em] text-noche-texto-suave uppercase">PIN de acceso</p>

      <div className="grid w-full grid-cols-3 gap-2.5" role="group" aria-label="Teclado del PIN">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" disabled={ocupado} onClick={() => onCambiar(agregarDigito(pin, d))} className={TECLA}>
            {d}
          </button>
        ))}
        <button type="button" disabled={ocupado} onClick={() => onCambiar('')} className={cx(TECLA, 'text-base')}>
          Borrar
        </button>
        <button type="button" disabled={ocupado} onClick={() => onCambiar(agregarDigito(pin, '0'))} className={TECLA}>
          0
        </button>
        <button type="button" disabled={ocupado} onClick={() => onCambiar(borrarDigito(pin))} className={TECLA} aria-label="Borrar un dígito">
          <IconoBorrar className="h-7 w-7" />
        </button>
      </div>

      <BotonOro onClick={onEntrar} disabled={!pinListo(pin) || ocupado} className="mt-1">
        {ocupado ? 'Entrando…' : 'Entrar a caja'}
      </BotonOro>
    </div>
  );
}

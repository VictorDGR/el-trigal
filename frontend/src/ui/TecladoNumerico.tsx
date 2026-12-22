import { cx } from './cx';
import { IconoBorrar } from './iconos';

const TECLA =
  'ds-mueve flex min-h-16 select-none items-center justify-center rounded-ds-md border border-borde bg-superficie text-3xl font-semibold text-texto tabular-nums shadow-ds-sm transition-[transform,background-color] duration-160 ease-presion hover:bg-superficie-hundida active:scale-[0.97] active:bg-superficie-hundida active:duration-0 disabled:opacity-45 disabled:active:scale-100';

interface Comun {
  onDigito: (d: string) => void;
  onBorrar: () => void;
  deshabilitado?: boolean;
}

/**
 * Teclado numérico grande (≥ 64 px), SPEC-008 §3. Reemplaza los dos teclados de la Fase 1.
 * - modo "cantidad": Limpiar · 0 · Borrar
 * - modo "pin": Borrar · 0 · Entrar (Entrar se activa con 4–6 dígitos)
 */
export function TecladoNumerico(
  props: (Comun & { modo?: 'cantidad'; onLimpiar: () => void }) | (Comun & { modo: 'pin'; onEntrar: () => void; entrarHabilitado: boolean; textoEntrar?: string }),
) {
  const { onDigito, onBorrar, deshabilitado } = props;
  const borrar = (
    <button type="button" onClick={onBorrar} disabled={deshabilitado} className={cx(TECLA, 'text-texto-suave')} aria-label="Borrar">
      <IconoBorrar />
    </button>
  );
  return (
    <div className="grid w-full grid-cols-3 gap-2" role="group" aria-label="Teclado numérico">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
        <button key={d} type="button" onClick={() => onDigito(d)} disabled={deshabilitado} className={TECLA}>
          {d}
        </button>
      ))}
      {props.modo === 'pin' ? (
        <>
          {borrar}
          <button type="button" onClick={() => onDigito('0')} disabled={deshabilitado} className={TECLA}>
            0
          </button>
          <button
            type="button"
            onClick={props.onEntrar}
            disabled={!props.entrarHabilitado}
            className={cx(TECLA, 'border-transparent bg-primario text-xl text-sobre-primario hover:bg-primario-hover active:bg-primario-presionado')}
          >
            {props.textoEntrar ?? 'Entrar'}
          </button>
        </>
      ) : (
        <>
          <button type="button" onClick={props.onLimpiar} disabled={deshabilitado} className={cx(TECLA, 'text-base text-texto-suave')}>
            Limpiar
          </button>
          <button type="button" onClick={() => onDigito('0')} disabled={deshabilitado} className={TECLA}>
            0
          </button>
          {borrar}
        </>
      )}
    </div>
  );
}

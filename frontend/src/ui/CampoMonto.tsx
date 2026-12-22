import { useId } from 'react';
import { parsearBs } from '@el-trigal/shared';
import { cx } from './cx';

/** Monto en bolivianos ("150" o "150,50"); quien lo usa convierte con parsearBs. SPEC-008 §3. */
export function CampoMonto({
  etiqueta,
  valor,
  onCambiar,
  tamano = 'lg',
  error,
  autoFocus,
}: {
  etiqueta: string;
  valor: string;
  onCambiar: (texto: string) => void;
  tamano?: 'lg' | 'xl';
  error?: string | null;
  autoFocus?: boolean;
}) {
  const id = useId();
  const invalido = valor.trim() !== '' && parsearBs(valor) === null;
  const mensaje = error ?? (invalido ? 'Escribe un monto válido, por ejemplo 150 o 150,50' : null);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-texto">
        {etiqueta}
      </label>
      <div
        className={cx(
          'flex items-center rounded-ds-md border-2 bg-superficie px-4 transition-colors duration-150',
          tamano === 'xl' ? 'min-h-16' : 'min-h-14',
          mensaje ? 'border-peligro' : 'border-borde-control focus-within:border-primario',
        )}
      >
        <span className="text-lg text-texto-suave">Bs</span>
        <input
          id={id}
          value={valor}
          onChange={(e) => onCambiar(e.target.value)}
          inputMode="decimal"
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder="0,00"
          aria-invalid={mensaje ? true : undefined}
          aria-describedby={mensaje ? `${id}-error` : undefined}
          className={cx('min-w-0 flex-1 self-stretch bg-transparent px-3 text-right font-bold tabular-nums outline-none placeholder:text-texto-suave/50', tamano === 'xl' ? 'text-monto' : 'text-2xl')}
        />
      </div>
      {mensaje && (
        <p id={`${id}-error`} className="text-sm font-medium text-peligro">
          {mensaje}
        </p>
      )}
    </div>
  );
}

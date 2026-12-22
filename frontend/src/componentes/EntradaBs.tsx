import { parsearBs } from '@el-trigal/shared';
import { cx } from '../ui/cx';

interface Props {
  valor: string;
  onCambiar: (texto: string) => void;
  autoFocus?: boolean;
  id?: string;
}

/** Campo de monto en Bs (estilo del design system; para formularios nuevos usar ui/CampoMonto). */
export function EntradaBs({ valor, onCambiar, autoFocus, id }: Props) {
  const invalido = valor.trim() !== '' && parsearBs(valor) === null;
  return (
    <div className="flex flex-col gap-1">
      <div className={cx('flex min-h-16 items-center rounded-ds-md border-2 bg-superficie px-4 transition-colors duration-150', invalido ? 'border-peligro' : 'border-borde-control focus-within:border-primario')}>
        <span className="text-xl text-texto-suave">Bs</span>
        <input
          id={id}
          value={valor}
          onChange={(e) => onCambiar(e.target.value)}
          inputMode="decimal"
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder="0,00"
          aria-invalid={invalido || undefined}
          className="min-w-0 flex-1 self-stretch bg-transparent px-3 text-right text-monto font-bold tabular-nums outline-none placeholder:text-texto-suave/50"
        />
      </div>
      {invalido && <span className="text-sm font-medium text-peligro">Escribe un monto válido, por ejemplo 150 o 150,50</span>}
    </div>
  );
}

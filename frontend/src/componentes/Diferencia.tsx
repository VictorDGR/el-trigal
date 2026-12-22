import { estadoArqueo, formatearBs } from '@el-trigal/shared';
import { cx } from '../ui/cx';
import { IconoCheck } from '../ui/iconos';

/** Diferencia del arqueo: oliva (éxito) si sobra o es exacta, rojo si falta; siempre con ícono y texto. */
export function Diferencia({ centavos, grande = false }: { centavos: number; grande?: boolean }) {
  const estado = estadoArqueo(centavos);
  const texto = estado === 'EXACTO' ? 'Exacto' : estado === 'SOBRA' ? `Sobra ${formatearBs(centavos)}` : `Falta ${formatearBs(-centavos)}`;
  const falta = estado === 'FALTA';
  return (
    <span
      key={centavos}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-full font-bold whitespace-nowrap tabular-nums',
        falta ? 'bg-peligro-suave text-peligro' : 'bg-exito-suave text-exito',
        grande ? 'animate-pop w-full rounded-ds-lg px-4 py-4 text-2xl' : 'px-3 py-1 text-sm',
      )}
    >
      {falta ? <span aria-hidden="true">!</span> : <IconoCheck className={grande ? 'h-6 w-6' : 'h-4 w-4'} />}
      {texto}
    </span>
  );
}

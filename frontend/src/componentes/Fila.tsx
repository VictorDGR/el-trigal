/** Fila etiqueta/valor para resúmenes de montos. */
export function Fila({ etiqueta, valor, fuerte = false }: { etiqueta: string; valor: string; fuerte?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-2.5 ${fuerte ? 'text-xl font-bold' : 'text-lg'}`}>
      <span className={fuerte ? '' : 'text-texto-suave'}>{etiqueta}</span>
      <span className="text-right whitespace-nowrap tabular-nums">{valor}</span>
    </div>
  );
}

import type { ReactNode } from 'react';
import { cx } from './cx';

export interface ColumnaTabla<T> {
  clave: string;
  titulo: string;
  numerica?: boolean;
  celda: (fila: T) => ReactNode;
  claseCelda?: (fila: T) => string | undefined;
}

/** Tabla con encabezado, números a la derecha, fila de totales y desplazamiento horizontal propio (SPEC-008 §3). */
export function Tabla<T>({
  columnas,
  filas,
  totales,
  clave,
  etiqueta,
}: {
  columnas: ColumnaTabla<T>[];
  filas: T[];
  totales?: Record<string, ReactNode> | null;
  clave: (fila: T, i: number) => string | number;
  etiqueta?: string;
}) {
  return (
    <div className="overflow-x-auto rounded-ds-lg border border-borde bg-superficie shadow-ds-sm">
      <table className="w-full min-w-max text-base" aria-label={etiqueta}>
        <thead>
          <tr className="bg-primario text-sobre-primario">
            {columnas.map((c) => (
              <th key={c.clave} scope="col" className={cx('px-3 py-2.5 text-sm font-semibold', c.numerica ? 'text-right' : 'text-left')}>
                {c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={clave(f, i)} className="border-t border-borde transition-colors hover:bg-superficie-hundida/60">
              {columnas.map((c) => (
                <td key={c.clave} className={cx('px-3 py-2', c.numerica && 'text-right tabular-nums', c.claseCelda?.(f))}>
                  {c.celda(f)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {totales && (
          <tfoot>
            <tr className="border-t-2 border-borde-control/40 bg-acento-suave font-bold" data-prueba="totales">
              {columnas.map((c) => (
                <td key={c.clave} className={cx('px-3 py-2.5', c.numerica && 'text-right tabular-nums')}>
                  {totales[c.clave] ?? ''}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

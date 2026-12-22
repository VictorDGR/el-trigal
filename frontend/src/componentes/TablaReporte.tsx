import { formatearCelda, type FilaReporte, type SeccionReporte } from '@el-trigal/shared';
import { Tabla } from '../ui/Tabla';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoGrafico } from '../ui/iconos';

/** Sección de reporte con la Tabla del design system (mismo formato de celdas que el PDF). */
export function TablaReporte({ seccion: s, mostrarTitulo }: { seccion: SeccionReporte; mostrarTitulo: boolean }) {
  const numerica = (tipo: string) => tipo === 'dinero' || tipo === 'entero';
  const totales = s.totales
    ? Object.fromEntries(
        s.columnas.map((c) => {
          const v = s.totales?.[c.clave] ?? null;
          const etiqueta = typeof v === 'string' && c.tipo !== 'texto' && Number.isNaN(Number(v));
          return [c.clave, v === null ? '' : etiqueta ? v : formatearCelda(v, c.tipo)];
        }),
      )
    : null;
  return (
    <section className="animate-aparecer flex flex-col gap-2">
      {mostrarTitulo && <h2 className="text-xl font-semibold">{s.titulo}</h2>}
      {s.filas.length === 0 ? (
        <EstadoVacio icono={<IconoGrafico />} titulo="Sin datos en este rango" texto="Prueba con otras fechas o quita algún filtro." />
      ) : (
        <Tabla<FilaReporte>
          etiqueta={s.titulo}
          filas={s.filas}
          clave={(_, i) => i}
          totales={totales}
          columnas={s.columnas.map((c) => ({
            clave: c.clave,
            titulo: c.titulo,
            numerica: numerica(c.tipo),
            celda: (f) => formatearCelda(f[c.clave] ?? null, c.tipo),
            claseCelda: (f) => (c.clave === 'diferencia' && Number(f[c.clave]) < 0 ? 'text-peligro font-semibold' : undefined),
          }))}
        />
      )}
    </section>
  );
}

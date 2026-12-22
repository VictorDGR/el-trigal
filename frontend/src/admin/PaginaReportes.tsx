import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { FiltroVentasSchema, formatearFechaHora, TIPOS_REPORTE, TITULOS_REPORTE, type ReporteApi, type TipoReporte } from '@el-trigal/shared';
import { descargar, mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { aParametros, FiltrosVentas, filtroInicial } from '../componentes/FiltrosVentas';
import { TablaReporte } from '../componentes/TablaReporte';

/** Admin → Reportes (SPEC-007 §5): la pantalla, el PDF y el Excel salen del mismo resultado del backend. */
export function PaginaReportes() {
  const [tipo, setTipo] = useState<TipoReporte>('ventas-por-dia');
  const [filtro, setFiltro] = useState(filtroInicial);
  const parametros = aParametros(filtro, false);
  const valido = FiltroVentasSchema.safeParse(Object.fromEntries(new URLSearchParams(parametros)));
  const reporte = useQuery({
    queryKey: ['reporte', tipo, parametros],
    queryFn: () => pedir<ReporteApi>(`/reportes/${tipo}?${parametros}`),
    enabled: valido.success,
  });
  const bajar = useMutation({
    mutationFn: (formato: 'pdf' | 'excel') =>
      descargar(`/reportes/${tipo}/${formato}?${parametros}`, `el-trigal_${tipo}_${filtro.desde}_${filtro.hasta}.${formato === 'pdf' ? 'pdf' : 'xlsx'}`),
  });

  return (
    <section className="flex flex-col gap-4">
      <h1 className="animate-entrar text-3xl font-bold">Reportes</h1>
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Reporte">
        {TIPOS_REPORTE.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tipo === t}
            onClick={() => setTipo(t)}
            className={`min-h-12 shrink-0 rounded-ds-md border-2 px-4 text-base font-semibold ${tipo === t ? 'border-primario bg-primario text-sobre-primario' : 'border-borde bg-superficie hover:bg-superficie-hundida'}`}
          >
            {TITULOS_REPORTE[t]}
          </button>
        ))}
      </div>
      <FiltrosVentas valores={filtro} onCambiar={setFiltro} conEstado={false} />
      {!valido.success && <Aviso tipo="error">{valido.error.issues[0]?.message}</Aviso>}

      <div className="grid grid-cols-2 gap-2 sm:flex">
        <button type="button" disabled={!reporte.data || bajar.isPending} onClick={() => bajar.mutate('pdf')} className="min-h-14 rounded-ds-md bg-peligro px-5 text-lg font-semibold text-sobre-primario hover:bg-peligro/90 disabled:opacity-50">
          Descargar PDF
        </button>
        <button type="button" disabled={!reporte.data || bajar.isPending} onClick={() => bajar.mutate('excel')} className="min-h-14 rounded-ds-md bg-primario px-5 text-lg font-semibold text-sobre-primario hover:bg-primario-hover disabled:opacity-50">
          Descargar Excel
        </button>
      </div>
      {bajar.isError && <Aviso tipo="error">{mensajeDeError(bajar.error)}</Aviso>}

      {reporte.isPending && valido.success && <p className="text-lg text-texto-suave">Generando…</p>}
      {reporte.isError && <Aviso tipo="error">{mensajeDeError(reporte.error)}</Aviso>}
      {reporte.data && (
        <div className="flex flex-col gap-4">
          <div className="text-texto-suave">
            <span className="font-semibold text-texto">{reporte.data.titulo}</span> · Generado {formatearFechaHora(reporte.data.generadoEn)}
            {reporte.data.filtros.map((f) => (
              <div key={f}>Filtro: {f}</div>
            ))}
          </div>
          {reporte.data.secciones.map((s) => (
            <TablaReporte key={s.titulo} seccion={s} mostrarTitulo={reporte.data.secciones.length > 1} />
          ))}
        </div>
      )}
    </section>
  );
}

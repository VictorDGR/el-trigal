import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatearFechaHora, type CierreApi, type ResumenParcialApi } from '@el-trigal/shared';
import { descargar, mensajeDeError, pedir } from '../../api/cliente';
import { Aviso } from '../../componentes/Aviso';
import { Badge } from '../../ui/Badge';
import { Boton } from '../../ui/Boton';
import { Campo, clasesEntrada } from '../../ui/Campo';
import { Modal } from '../../ui/Modal';
import { Skeleton } from '../../ui/Skeleton';
import { CLAVE_CIERRES } from './PaginaCierres';
import { VistaAnalisis } from './VistaAnalisis';

const PRINCIPALES: [string, string][] = [
  ['total_bs', 'Total vendido'],
  ['num_ventas', 'Ventas'],
  ['panes_entregados', 'Panes entregados'],
  ['efectivo_bs', 'Efectivo'],
  ['qr_bs', 'QR'],
  ['ticket_promedio_bs', 'Ticket promedio'],
  ['var_total_vs_promedio_7d', 'Vs. promedio 7 días'],
  ['anulaciones_bs', 'Anulado'],
];
const etiqueta = (k: string) => k.replace(/_/g, ' ').replace(/\bbs\b/, '(Bs)').replace(/^./, (l) => l.toUpperCase());

/** Detalle de un cierre (SPEC-014 §8): cifras, análisis "Generado por IA", PDF, reintentar y reabrir. */
export function PaginaCierreDetalle() {
  const { fecha = '' } = useParams();
  const qc = useQueryClient();
  const d = useQuery({
    queryKey: [...CLAVE_CIERRES, 'detalle', fecha],
    queryFn: () => pedir<{ versiones: CierreApi[]; resumenes: ResumenParcialApi[] }>(`/cierres/${fecha}`),
    refetchInterval: (q) => (q.state.data?.versiones[0]?.analisis?.estado === 'PENDIENTE' ? 10_000 : false),
  });
  const [reabriendo, setReabriendo] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const refrescar = () => void qc.invalidateQueries({ queryKey: CLAVE_CIERRES });
  const reintentar = useMutation({ mutationFn: () => pedir<CierreApi>(`/cierres/${fecha}/reintentar-analisis`, { metodo: 'POST' }), onSuccess: refrescar, onError: (e) => setError(mensajeDeError(e)) });
  const reabrir = useMutation({
    mutationFn: () => pedir<CierreApi>(`/cierres/${fecha}/reabrir`, { metodo: 'POST', cuerpo: { motivo } }),
    onSuccess: () => {
      setReabriendo(false);
      setMotivo('');
      refrescar();
    },
    onError: (e) => setError(mensajeDeError(e)),
  });
  const volverACerrar = useMutation({
    mutationFn: () => pedir<CierreApi>('/admin/cierre-dia', { metodo: 'POST', cuerpo: { fecha, forzar: true } }),
    onSuccess: refrescar,
    onError: (e) => setError(mensajeDeError(e)),
  });
  const pdf = useMutation({ mutationFn: (v: number) => descargar(`/cierres/${fecha}/pdf?version=${v}`, `cierre-el-trigal-${fecha}-v${v}.pdf`), onError: (e) => setError(mensajeDeError(e)) });

  if (d.isPending) return <Skeleton className="h-96 rounded-ds-xl" />;
  if (d.isError) return <Aviso tipo="error">{mensajeDeError(d.error)}</Aviso>;
  const [actual, ...anteriores] = d.data.versiones;
  const titulo = fecha.split('-').reverse().join('/');

  return (
    <section className="flex flex-col gap-4">
      <Link to="/admin/cierres" className="self-start font-semibold text-primario underline-offset-4 hover:underline">
        ← Cierres
      </Link>
      <h1 className="animate-entrar text-3xl font-bold">Cierre del {titulo}</h1>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!actual && <Aviso tipo="info">Este día todavía no se cerró.</Aviso>}
      {actual && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tono={actual.estado === 'VIGENTE' ? 'exito' : 'aviso'}>{actual.estado === 'VIGENTE' ? 'Vigente' : 'Reabierto'}</Badge>
            <Badge tono="neutro">Versión {actual.version}</Badge>
            {actual.forzado && <Badge tono="aviso">Cierre con turnos abiertos</Badge>}
            <span className="text-sm text-texto-suave">
              {formatearFechaHora(actual.creadoEn)} · {actual.creadoPor ?? 'automático'}
              {actual.envio && ` · envío ${actual.envio.estado.toLowerCase()}`}
            </span>
          </div>
          {actual.estado === 'REABIERTO' && (
            <div className="flex flex-col gap-2">
              <Aviso tipo="aviso">El día está reabierto ({actual.motivoReapertura}). Cuando termines de corregir, ciérralo de nuevo: se genera la versión {actual.version + 1} con un nuevo análisis e informe.</Aviso>
              <Boton tamano="lg" className="self-start" onClick={() => volverACerrar.mutate()} disabled={volverACerrar.isPending}>
                {volverACerrar.isPending ? 'Cerrando…' : `Cerrar de nuevo (versión ${actual.version + 1})`}
              </Boton>
            </div>
          )}

          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {PRINCIPALES.filter(([k]) => actual.consolidado.cifras[k]).map(([k, t]) => (
              <li key={k} className="rounded-ds-lg border border-borde bg-superficie p-3 shadow-ds-sm">
                <p className="text-sm text-texto-suave">{t}</p>
                <p className="text-xl font-bold tabular-nums">{actual.consolidado.cifras[k]}</p>
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-3 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm">
            <h2 className="text-xl font-semibold">Análisis</h2>
            <VistaAnalisis analisis={actual.analisis} />
            <div className="flex flex-wrap gap-2">
              <Boton variante="secundario" onClick={() => pdf.mutate(actual.version)} disabled={pdf.isPending}>
                {pdf.isPending ? 'Generando…' : 'Descargar PDF'}
              </Boton>
              {actual.estado === 'VIGENTE' && actual.analisis && actual.analisis.estado !== 'VALIDADO' && actual.analisis.estado !== 'PENDIENTE' && (
                <Boton variante="secundario" onClick={() => reintentar.mutate()} disabled={reintentar.isPending}>
                  Reintentar análisis
                </Boton>
              )}
              {actual.estado === 'VIGENTE' && (
                <Boton variante="peligro" onClick={() => setReabriendo(true)}>
                  Reabrir día
                </Boton>
              )}
            </div>
          </div>

          <details className="rounded-ds-xl border border-borde bg-superficie p-4 shadow-ds-sm">
            <summary className="flex min-h-12 cursor-pointer items-center font-semibold">Todas las cifras calculadas por el sistema</summary>
            <table className="mt-2 w-full text-base">
              <tbody>
                {Object.entries(actual.consolidado.cifras).map(([k, v]) => (
                  <tr key={k} className="border-b border-borde last:border-0">
                    <th scope="row" className="py-1.5 text-left font-normal text-texto-suave">
                      {etiqueta(k)}
                    </th>
                    <td className="py-1.5 text-right font-semibold tabular-nums">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}

      {d.data.resumenes.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Resúmenes parciales</h2>
          {d.data.resumenes.map((r) => (
            <div key={r.id} className="flex flex-col gap-2 rounded-ds-xl border border-borde bg-superficie p-4 shadow-ds-sm">
              <p className="font-semibold">
                Resumen parcial hasta las {r.hasta} · <span className="text-texto-suave">{r.cifras.total_bs}</span>
              </p>
              <VistaAnalisis analisis={r.analisis} />
            </div>
          ))}
        </div>
      )}

      {anteriores.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">Versiones anteriores</h2>
          {anteriores.map((v) => (
            <div key={v.id} className="flex flex-wrap items-center gap-3 rounded-ds-lg border border-borde bg-superficie p-3">
              <Badge tono="neutro">Versión {v.version}</Badge>
              <span className="flex-1 text-base">
                {v.consolidado.cifras.total_bs} · reabierto {v.reabiertoEn ? formatearFechaHora(v.reabiertoEn) : ''}
              </span>
              <Boton variante="fantasma" onClick={() => pdf.mutate(v.version)}>
                PDF
              </Boton>
            </div>
          ))}
        </div>
      )}

      <Modal
        abierto={reabriendo}
        onCerrar={() => setReabriendo(false)}
        titulo="Reabrir el día"
        acciones={
          <>
            <Boton variante="secundario" onClick={() => setReabriendo(false)}>
              Cancelar
            </Boton>
            <Boton variante="peligro" disabled={motivo.trim().length < 5 || reabrir.isPending} onClick={() => reabrir.mutate()}>
              {reabrir.isPending ? 'Reabriendo…' : 'Reabrir'}
            </Boton>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-base text-texto-suave">Podrás corregir ventas y carros de este día. Al volver a cerrar se crea la versión {actual ? actual.version + 1 : 2} con un nuevo análisis e informe. El motivo queda solo en el sistema.</p>
          <Campo etiqueta="Motivo (obligatorio)">
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} className={clasesEntrada} autoFocus />
          </Campo>
        </div>
      </Modal>
    </section>
  );
}

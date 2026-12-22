import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AnularVentaSchema,
  fechaNegocio,
  formatearBs,
  formatearFechaHora,
  type SolicitudAnulacionApi,
  type VentaApi,
} from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO, Campo, ENTRADA } from '../componentes/Formulario';
import { TarjetaVenta } from '../componentes/TarjetaVenta';
import { Boton } from '../ui/Boton';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoCheck } from '../ui/iconos';
import { Modal } from '../ui/Modal';
import { SelectorSegmentado } from '../ui/Selector';
import { SkeletonTarjetas } from '../ui/Skeleton';

type Pestana = 'pendientes' | 'historial' | 'anular';

export const CLAVE_PENDIENTES = ['anulaciones', 'PENDIENTE'];

/** Admin → Anulaciones: pendientes (aprobar/rechazar), historial y anulación directa. */
export function PaginaAnulaciones() {
  const [pestana, setPestana] = useState<Pestana>('pendientes');
  const pendientes = useQuery({
    queryKey: CLAVE_PENDIENTES,
    queryFn: () => pedir<SolicitudAnulacionApi[]>('/anulaciones?estado=PENDIENTE'),
  });

  return (
    <section className="flex flex-col gap-4">
      <h1 className="animate-entrar text-3xl font-bold">Anulaciones</h1>
      <SelectorSegmentado
        etiqueta="Sección"
        valor={pestana}
        onCambiar={setPestana}
        opciones={[
          { valor: 'pendientes', texto: <span className="text-sm leading-tight sm:text-base">Pendientes{pendientes.data?.length ? ` (${pendientes.data.length})` : ''}</span> },
          { valor: 'historial', texto: <span className="text-sm leading-tight sm:text-base">Historial</span> },
          { valor: 'anular', texto: <span className="text-sm leading-tight sm:text-base">Anular venta</span> },
        ]}
      />
      <div key={pestana} className="animate-aparecer">
      {pestana === 'pendientes' && <Pendientes />}
      {pestana === 'historial' && <Historial />}
      {pestana === 'anular' && <AnularDirecto />}
      </div>
    </section>
  );
}

function useRefrescar() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['anulaciones'] });
    void qc.invalidateQueries({ queryKey: ['ventas-admin'] });
    void qc.invalidateQueries({ queryKey: ['stock'] });
  };
}

function Pendientes() {
  const lista = useQuery({ queryKey: CLAVE_PENDIENTES, queryFn: () => pedir<SolicitudAnulacionApi[]>('/anulaciones?estado=PENDIENTE') });
  if (lista.isPending) return <SkeletonTarjetas />;
  if (lista.isError) return <Aviso tipo="error">{mensajeDeError(lista.error)}</Aviso>;
  if (lista.data.length === 0) return <EstadoVacio icono={<IconoCheck className="h-7 w-7" />} titulo="No hay solicitudes pendientes" texto="Cuando un cajero pida anular una venta, aparecerá aquí." />;
  return (
    <ul className="flex flex-col gap-3">
      {lista.data.map((s) => (
        <TarjetaVenta key={s.id} venta={s.venta} mostrarCajero>
          <ResolverSolicitud solicitud={s} />
        </TarjetaVenta>
      ))}
    </ul>
  );
}

function ResolverSolicitud({ solicitud: s }: { solicitud: SolicitudAnulacionApi }) {
  const refrescar = useRefrescar();
  const [accion, setAccion] = useState<'aprobar' | 'rechazar' | null>(null);
  const [comentario, setComentario] = useState('');
  const [error, setError] = useState<string | null>(null);
  const resolver = useMutation({
    mutationFn: (a: 'aprobar' | 'rechazar') => pedir(`/anulaciones/${s.id}/${a}`, { metodo: 'POST', cuerpo: { comentario } }),
    onSuccess: () => {
      setAccion(null);
      refrescar();
    },
    onError: (e) => {
      setError(mensajeDeError(e));
      refrescar();
    },
  });
  return (
    <div className="flex flex-col gap-3 rounded-ds-md bg-aviso-suave p-3">
      <p className="text-base">
        <span className="font-semibold">{s.solicitadaPorNombre}</span> pidió anular el {formatearFechaHora(s.creadaEn)}:
        <span className="block text-lg">“{s.motivo}”</span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Boton variante="peligro" onClick={() => { setError(null); setAccion('aprobar'); }}>
          Aprobar (anular)
        </Boton>
        <Boton variante="secundario" onClick={() => { setError(null); setAccion('rechazar'); }}>
          Rechazar
        </Boton>
      </div>
      <Modal
        abierto={accion !== null}
        onCerrar={() => setAccion(null)}
        titulo={accion === 'aprobar' ? `¿Anular la venta N.º ${s.venta.id}?` : `¿Rechazar la solicitud?`}
        acciones={
          <>
            <Boton variante="secundario" onClick={() => setAccion(null)}>
              Cancelar
            </Boton>
            <Boton variante={accion === 'aprobar' ? 'peligro' : 'primario'} disabled={resolver.isPending} onClick={() => accion && resolver.mutate(accion)}>
              {resolver.isPending ? 'Guardando…' : accion === 'aprobar' ? 'Sí, anular' : 'Sí, rechazar'}
            </Boton>
          </>
        }
      >
        <p className="text-base text-texto-suave">
          {accion === 'aprobar'
            ? `La venta de ${formatearBs(s.venta.totalCentavos)} queda ANULADA: deja de contar en totales, efectivo/QR y stock. No se borra.`
            : 'La venta sigue válida. El cajero podrá volver a solicitarla.'}
        </p>
        <Campo etiqueta="Comentario (opcional)">
          <input value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={300} className={ENTRADA} />
        </Campo>
        {error && <Aviso tipo="error">{error}</Aviso>}
      </Modal>
    </div>
  );
}

function Historial() {
  const lista = useQuery({ queryKey: ['anulaciones', 'todas'], queryFn: () => pedir<SolicitudAnulacionApi[]>('/anulaciones') });
  if (lista.isPending) return <SkeletonTarjetas />;
  if (lista.isError) return <Aviso tipo="error">{mensajeDeError(lista.error)}</Aviso>;
  const resueltas = lista.data.filter((s) => s.estado !== 'PENDIENTE');
  if (resueltas.length === 0) return <Aviso tipo="info">Todavía no hay anulaciones resueltas.</Aviso>;
  return (
    <ul className="flex flex-col gap-3">
      {resueltas.map((s) => (
        <TarjetaVenta key={s.id} venta={s.venta} mostrarCajero>
          <div className={`rounded-ds-md p-3 text-base ${s.estado === 'APROBADA' ? 'bg-peligro-suave' : 'bg-superficie-hundida'}`}>
            <div className="font-semibold">{s.estado === 'APROBADA' ? 'Anulación aprobada' : 'Anulación rechazada'}</div>
            <div>
              Solicitó: {s.solicitadaPorNombre} · {formatearFechaHora(s.creadaEn)}
            </div>
            <div>
              {s.estado === 'APROBADA' ? 'Aprobó' : 'Rechazó'}: {s.resueltaPorNombre} · {s.resueltaEn ? formatearFechaHora(s.resueltaEn) : '—'}
            </div>
            <div>Motivo: “{s.motivo}”</div>
            {s.comentarioAdmin && <div>Comentario: “{s.comentarioAdmin}”</div>}
          </div>
        </TarjetaVenta>
      ))}
    </ul>
  );
}

function AnularDirecto() {
  const hoy = fechaNegocio();
  const [fecha, setFecha] = useState(hoy);
  const [abierta, setAbierta] = useState<number | null>(null);
  const ventas = useQuery({ queryKey: ['ventas-admin', fecha], queryFn: () => pedir<VentaApi[]>(`/ventas?fecha=${fecha}`) });
  return (
    <div className="flex flex-col gap-3">
      <div className="max-w-xs">
        <Campo etiqueta="Fecha">
          <input type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value || hoy)} className={ENTRADA} />
        </Campo>
      </div>
      {ventas.isError && <Aviso tipo="error">{mensajeDeError(ventas.error)}</Aviso>}
      {ventas.data?.length === 0 && <Aviso tipo="info">No hay ventas en esta fecha.</Aviso>}
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {ventas.data?.map((v) => (
          <TarjetaVenta key={v.id} venta={v} mostrarCajero>
            {v.estado === 'VALIDA' && (
              <button type="button" onClick={() => setAbierta(v.id)} className={`${BOTON_SECUNDARIO} self-start text-peligro`}>
                Anular
              </button>
            )}
          </TarjetaVenta>
        ))}
      </ul>
      {(() => {
        const v = ventas.data?.find((x) => x.id === abierta);
        return (
          <Modal abierto={v !== undefined} onCerrar={() => setAbierta(null)} titulo={v ? `Anular la venta N.º ${v.id} · ${formatearBs(v.totalCentavos)}` : ''}>
            {v && <FormAnular venta={v} onCerrar={() => setAbierta(null)} />}
          </Modal>
        );
      })()}
    </div>
  );
}

function FormAnular({ venta, onCerrar }: { venta: VentaApi; onCerrar: () => void }) {
  const refrescar = useRefrescar();
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const anular = useMutation({
    mutationFn: (m: string) => pedir(`/ventas/${venta.id}/anular`, { metodo: 'POST', cuerpo: { motivo: m } }),
    onSuccess: () => {
      refrescar();
      onCerrar();
    },
    onError: (e) => setError(mensajeDeError(e)),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = AnularVentaSchema.safeParse({ motivo });
        if (!d.success) {
          setError(d.error.issues[0]?.message ?? 'Escribe el motivo');
          return;
        }
        anular.mutate(d.data.motivo);
      }}
      noValidate
      className="flex flex-col gap-3"
    >
      {venta.anulacion?.estado === 'PENDIENTE' && (
        <p className="text-sm">Esta venta tiene una solicitud pendiente de {venta.anulacion.motivo ? `“${venta.anulacion.motivo}”` : 'un cajero'}: se aprobará.</p>
      )}
      <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} placeholder="Motivo (obligatorio)" autoFocus className={ENTRADA} aria-label="Motivo" />
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Boton variante="secundario" onClick={onCerrar}>
          Cancelar
        </Boton>
        <Boton type="submit" variante="peligro" disabled={anular.isPending}>
          {anular.isPending ? 'Anulando…' : 'Anular venta'}
        </Boton>
      </div>
    </form>
  );
}

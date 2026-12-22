import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatearBs, formatearFechaHora, MENSAJES_SYNC, SolicitarAnulacionSchema, type VentaApi } from '@el-trigal/shared';
import { conRespaldo, useCajaLocal } from './local/CajaLocal';
import { IconoReloj } from '../ui/iconos';
import { nombreCorto } from './venta';
import { ErrorApi, mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO } from '../componentes/Formulario';
import { TarjetaVenta } from '../componentes/TarjetaVenta';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoLista } from '../ui/iconos';
import { Modal } from '../ui/Modal';
import { SkeletonTarjetas } from '../ui/Skeleton';

/** /caja/ventas: "Ventas de mi turno". Tocar una venta → "Solicitar anulación" con motivo. */
export function PaginaMisVentas() {
  const ventas = useQuery({ queryKey: ['ventas-turno'], queryFn: () => conRespaldo('ventas-turno', () => pedir<VentaApi[]>('/ventas/turno-actual')) });
  // SPEC-015 §5, §12: las pendientes con reloj; las rechazadas en rojo.
  const caja = useCajaLocal();
  const locales = caja.elementos.filter((e) => e.tipo === 'VENTA');
  const nombres = new Map((caja.catalogo?.tipos ?? []).map((t) => [t.id, nombreCorto(t.nombre)]));
  const [abierta, setAbierta] = useState<number | null>(null);

  const sinTurno = ventas.error instanceof ErrorApi && ventas.error.status === 409;

  return (
    <section className="flex flex-col gap-4">
      <h1 className="animate-entrar text-3xl font-bold">Ventas de mi turno</h1>
      {ventas.isPending && <SkeletonTarjetas />}
      {sinTurno && (
        <Aviso tipo="info">
          No tienes la caja abierta.{' '}
          <Link to="/caja" className="font-semibold underline">
            Abrir caja
          </Link>
        </Aviso>
      )}
      {ventas.isError && !sinTurno && <Aviso tipo="error">{mensajeDeError(ventas.error)}</Aviso>}
      {locales.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label="Ventas sin sincronizar">
          {locales.map((e) =>
            e.tipo === 'VENTA' ? (
              <li key={e.uuid} className={`flex flex-col gap-1 rounded-ds-lg border px-4 py-3 shadow-ds-sm ${e.estado === 'RECHAZADA' ? 'border-peligro/50 bg-peligro-suave' : 'border-borde bg-superficie-hundida'}`}>
                <span className="flex flex-wrap items-center gap-2">
                  {e.estado === 'PENDIENTE' ? <IconoReloj className="h-5 w-5 text-texto-suave" /> : null}
                  <span className="text-lg font-bold tabular-nums">{formatearBs(e.datos.totalCentavos)}</span>
                  <span className="text-texto-suave">{e.datos.metodoPago === 'QR' ? 'QR' : 'Efectivo'} · {formatearFechaHora(e.datos.creadaEnDispositivo).slice(-5)}</span>
                  <span className={`ml-auto text-sm font-semibold ${e.estado === 'RECHAZADA' ? 'text-peligro' : 'text-texto-suave'}`}>{e.estado === 'PENDIENTE' ? 'Pendiente de sincronizar' : 'No registrada'}</span>
                </span>
                <span>{e.datos.lineas.map((l) => `${nombres.get(l.tipoPanId) ?? 'Pan'}: ${l.panesEntregados} panes`).join(' · ')}</span>
                {e.estado === 'RECHAZADA' && (
                  <span className="font-semibold text-peligro">{e.motivo === MENSAJES_SYNC.turnoCerrado ? MENSAJES_SYNC.avisoRechazoTurno : `${e.motivo ?? 'Rechazada'}. Avisa al administrador`}</span>
                )}
              </li>
            ) : null,
          )}
        </ul>
      )}
      {ventas.data?.length === 0 && locales.length === 0 && <EstadoVacio icono={<IconoLista />} titulo="Todavía no hay ventas" texto="Las ventas de este turno aparecerán aquí." />}
      <ul className="flex flex-col gap-3">
        {ventas.data?.map((v) => {
          const puedeSolicitar = v.estado === 'VALIDA' && v.anulacion?.estado !== 'PENDIENTE';
          return (
            <TarjetaVenta key={v.id} venta={v}>
              {puedeSolicitar && (
                <button type="button" onClick={() => setAbierta(v.id)} disabled={!caja.enLinea} className={`${BOTON_SECUNDARIO} self-start`}>
                  {caja.enLinea ? 'Solicitar anulación' : `Solicitar anulación · ${MENSAJES_SYNC.necesitaConexion}`}
                </button>
              )}
            </TarjetaVenta>
          );
        })}
      </ul>

      <Modal abierto={abierta !== null} onCerrar={() => setAbierta(null)} titulo={`Solicitar anulación · Venta N.º ${abierta ?? ''}`}>
        {abierta !== null && <FormSolicitud ventaId={abierta} onCerrar={() => setAbierta(null)} />}
      </Modal>
    </section>
  );
}

function FormSolicitud({ ventaId, onCerrar }: { ventaId: number; onCerrar: () => void }) {
  const qc = useQueryClient();
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const solicitar = useMutation({
    mutationFn: (m: string) => pedir(`/ventas/${ventaId}/solicitar-anulacion`, { metodo: 'POST', cuerpo: { motivo: m } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ventas-turno'] });
      onCerrar();
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    const datos = SolicitarAnulacionSchema.safeParse({ motivo });
    if (!datos.success) {
      setError(datos.error.issues[0]?.message ?? 'Escribe el motivo');
      return;
    }
    solicitar.mutate(datos.data.motivo);
  }

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Motivo (obligatorio)</span>
        <textarea
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          maxLength={300}
          autoFocus
          rows={3}
          className="rounded-ds-md border-2 border-borde-control bg-superficie px-3 py-2 text-lg outline-none focus:border-primario"
        />
      </label>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <p className="text-sm text-texto-suave">El administrador decide si la anula. La venta no se borra.</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCerrar} className={BOTON_SECUNDARIO}>
          Cancelar
        </button>
        <button type="submit" disabled={solicitar.isPending} className={`${BOTON_PRINCIPAL} sm:w-auto`}>
          {solicitar.isPending ? 'Enviando…' : 'Enviar solicitud'}
        </button>
      </div>
    </form>
  );
}

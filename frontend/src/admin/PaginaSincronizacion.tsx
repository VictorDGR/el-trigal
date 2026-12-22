import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  formatearBs,
  formatearFecha,
  formatearFechaHora,
  RegistrarRechazoSchema,
  ResolverRechazoSchema,
  textoTrasCierre,
  type ListaSyncAdminApi,
  type RechazoSyncApi,
} from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { Badge } from '../ui/Badge';
import { Boton } from '../ui/Boton';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoSincronizar } from '../ui/iconos';
import { Modal } from '../ui/Modal';
import { SkeletonTarjetas } from '../ui/Skeleton';
import { motorDelNavegador } from '../caja/local/CajaLocal';
import type { ElementoCola } from '../caja/local/almacen';

export const CLAVE_SYNC_ADMIN = ['admin', 'sync'] as const;

type Accion = { r: RechazoSyncApi; tipo: 'TURNO_ABIERTO' | 'AJUSTE' | 'RESOLVER' };

/** Admin → Sincronización (SPEC-015 §8, L4): lo que la caja no pudo registrar y las ventas marcadas. Nada se borra. */
export function PaginaSincronizacion() {
  const lista = useQuery({ queryKey: CLAVE_SYNC_ADMIN, queryFn: () => pedir<ListaSyncAdminApi>('/admin/sync/rechazos'), refetchInterval: 30_000 });
  const [accion, setAccion] = useState<Accion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const pendientes = lista.data?.rechazos.filter((r) => !r.resuelto) ?? [];
  const resueltos = lista.data?.rechazos.filter((r) => r.resuelto) ?? [];
  // "N ventas del {fecha} llegaron después del cierre"
  const trasCierre = new Map<string, number>();
  for (const v of lista.data?.marcadas ?? []) if (v.sincronizadaTrasCierre) trasCierre.set(v.fechaNegocio, (trasCierre.get(v.fechaNegocio) ?? 0) + 1);

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="animate-entrar text-3xl font-bold">Sincronización</h1>
        <p className="mt-1 text-texto-suave">Ventas y carros que la caja cobró sin conexión y el servidor no pudo registrar, y ventas que llegaron con alguna marca.</p>
      </div>

      <ColaDeEsteDispositivo />

      {[...trasCierre].map(([fecha, n]) => (
        <Aviso key={fecha} tipo="aviso">
          {textoTrasCierre(n, 0, formatearFecha(fecha))}.{' '}
          <Link to={`/admin/cierres/${fecha}`} className="font-semibold underline">
            Ir al cierre
          </Link>
        </Aviso>
      ))}
      {aviso && <Aviso tipo="exito">{aviso}</Aviso>}
      {lista.isError && <Aviso tipo="error">{mensajeDeError(lista.error)}</Aviso>}
      {lista.isPending && <SkeletonTarjetas cantidad={2} />}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Por revisar ({pendientes.length})</h2>
        {lista.data && pendientes.length === 0 && <EstadoVacio icono={<IconoSincronizar className="h-8 w-8" />} titulo="Nada por revisar" texto="Todo lo que cobró la caja sin conexión quedó registrado." />}
        <ul className="flex flex-col gap-3">
          {pendientes.map((r) => (
            <TarjetaRechazo key={r.id} r={r}>
              <div className="flex flex-wrap gap-2">
                {r.tipo === 'VENTA' && r.turnoAbiertoId !== null && <Boton onClick={() => setAccion({ r, tipo: 'TURNO_ABIERTO' })}>Registrar en su turno abierto</Boton>}
                {r.tipo === 'VENTA' && (
                  <Boton variante={r.turnoAbiertoId !== null ? 'secundario' : 'primario'} onClick={() => setAccion({ r, tipo: 'AJUSTE' })}>
                    Registrar en un turno de ajuste
                  </Boton>
                )}
                <Boton variante="secundario" onClick={() => setAccion({ r, tipo: 'RESOLVER' })}>
                  Marcar como resuelto
                </Boton>
              </div>
            </TarjetaRechazo>
          ))}
        </ul>
      </section>

      {(lista.data?.marcadas.length ?? 0) > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Ventas marcadas</h2>
          <ul className="flex flex-col gap-2">
            {lista.data!.marcadas.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-2 rounded-ds-lg border border-borde bg-superficie px-4 py-3 shadow-ds-sm">
                <span className="font-semibold">Venta N.º {v.id}</span>
                <span className="text-texto-suave">
                  {formatearFecha(v.fechaNegocio)} · {formatearFechaHora(v.creadaEn).slice(-5)} · {v.cajeroNombre}
                </span>
                <span className="font-bold tabular-nums">{formatearBs(v.totalCentavos)}</span>
                <span className="flex flex-wrap gap-1 md:ml-auto">
                  {v.origen === 'OFFLINE' && <Badge>Sin conexión</Badge>}
                  {v.diferenciaPrecio && <Badge tono="aviso">Precio anterior · diferencia {formatearBs(v.diferenciaPrecioCentavos ?? 0)}</Badge>}
                  {v.relojDudoso && <Badge tono="aviso">Reloj dudoso</Badge>}
                  {v.sincronizadaTrasCierre && <Badge tono="peligro">Llegó después del cierre</Badge>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {resueltos.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Resueltos</h2>
          <ul className="flex flex-col gap-2">
            {resueltos.map((r) => (
              <TarjetaRechazo key={r.id} r={r} />
            ))}
          </ul>
        </section>
      )}

      {accion && (
        <ModalAccion
          accion={accion}
          onCerrar={() => setAccion(null)}
          onListo={(texto) => {
            setAccion(null);
            setAviso(texto);
          }}
        />
      )}
    </section>
  );
}

function TarjetaRechazo({ r, children }: { r: RechazoSyncApi; children?: React.ReactNode }) {
  return (
    <li className={`flex flex-col gap-2 rounded-ds-lg border px-4 py-3 shadow-ds-sm ${r.resuelto ? 'border-borde bg-superficie' : 'border-peligro/40 bg-superficie'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tono={r.resuelto ? 'exito' : 'peligro'}>{r.resuelto ? 'Resuelto' : r.tipo === 'VENTA' ? 'Venta no registrada' : 'Carro no registrado'}</Badge>
        <span className="font-semibold">{r.cajeroNombre}</span>
        {r.resumen.totalCentavos !== null && <span className="text-lg font-bold tabular-nums">{formatearBs(r.resumen.totalCentavos)}</span>}
        {r.resumen.metodoPago && <span className="text-texto-suave">{r.resumen.metodoPago === 'QR' ? 'QR' : 'Efectivo'}</span>}
        <span className="text-sm text-texto-suave md:ml-auto">
          {r.resumen.hora ? `Cobrada ${formatearFechaHora(r.resumen.hora)}` : ''} · Llegó {formatearFechaHora(r.creadoEn)}
        </span>
      </div>
      <p>{r.resumen.detalle}</p>
      <p className="font-semibold text-peligro">Motivo: {r.motivo}</p>
      {r.resuelto && (
        <p className="text-sm text-texto-suave">
          {r.ventaId !== null ? `Registrada como venta N.º ${r.ventaId}. ` : ''}Nota: {r.notaResolucion}
        </p>
      )}
      {children}
    </li>
  );
}

function ModalAccion({ accion, onCerrar, onListo }: { accion: Accion; onCerrar: () => void; onListo: (texto: string) => void }) {
  const qc = useQueryClient();
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const titulos = { TURNO_ABIERTO: 'Registrar en su turno abierto', AJUSTE: 'Registrar en un turno de ajuste', RESOLVER: 'Marcar como resuelto' } as const;
  const enviar = useMutation({
    mutationFn: (n: string) =>
      accion.tipo === 'RESOLVER'
        ? pedir<{ ok: true }>(`/admin/sync/rechazos/${accion.r.id}/resolver`, { metodo: 'POST', cuerpo: { nota: n } })
        : pedir<{ ok: true; ventaId: number }>(`/admin/sync/rechazos/${accion.r.id}/registrar`, { metodo: 'POST', cuerpo: { destino: accion.tipo, nota: n } }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: CLAVE_SYNC_ADMIN });
      onListo('ventaId' in r ? `Venta registrada (N.º ${r.ventaId}).` : 'Marcado como resuelto.');
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  function confirmar(e: FormEvent) {
    e.preventDefault();
    const d = accion.tipo === 'RESOLVER' ? ResolverRechazoSchema.safeParse({ nota }) : RegistrarRechazoSchema.safeParse({ nota, destino: accion.tipo });
    if (!d.success) {
      setError(d.error.issues[0]?.message ?? 'Escribe una nota');
      return;
    }
    setError(null);
    enviar.mutate(d.data.nota);
  }

  return (
    <Modal abierto onCerrar={onCerrar} titulo={titulos[accion.tipo]}>
      <form onSubmit={confirmar} noValidate className="flex flex-col gap-3">
        {accion.tipo === 'AJUSTE' && <p className="text-texto-suave">Se crea un turno de ajuste de {accion.r.cajeroNombre}, ya cerrado y sin diferencia, solo con esta venta. No manda correo de turno ni de descuadre.</p>}
        {accion.tipo === 'TURNO_ABIERTO' && <p className="text-texto-suave">La venta entra al turno abierto de {accion.r.cajeroNombre} y cuenta en su arqueo.</p>}
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Nota (obligatoria)</span>
          <textarea value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} rows={3} autoFocus className="rounded-ds-md border-2 border-borde-control bg-superficie px-3 py-2 text-lg outline-none focus:border-primario" />
        </label>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" disabled={enviar.isPending}>
            {enviar.isPending ? 'Guardando…' : 'Confirmar'}
          </Boton>
        </div>
      </form>
    </Modal>
  );
}

/** §7: "Sincronizar como admin" las ventas que quedaron en ESTE dispositivo (p. ej. de un cajero desactivado). */
function ColaDeEsteDispositivo() {
  const qc = useQueryClient();
  const [cola, setCola] = useState<ElementoCola[]>([]);
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const motor = motorDelNavegador();

  useEffect(() => {
    void motor.iniciar().then(() => motor.listar().then(setCola));
  }, [motor]);

  const porCajero = new Map<number, ElementoCola[]>();
  for (const e of cola) if (e.estado === 'PENDIENTE') porCajero.set(e.cajeroId, [...(porCajero.get(e.cajeroId) ?? []), e]);
  if (porCajero.size === 0) return null;

  async function sincronizar(cajeroId: number) {
    setOcupado(cajeroId);
    setMensaje(null);
    await motor.comprobarConexion();
    const ok = await motor.sincronizar(cajeroId);
    setCola(await motor.listar());
    setOcupado(null);
    setMensaje(ok ? 'Sincronizado.' : (motor.estado.ultimoError ?? 'No se pudo sincronizar. Revisa la conexión e intenta de nuevo.'));
    void qc.invalidateQueries({ queryKey: CLAVE_SYNC_ADMIN });
  }

  return (
    <section className="flex flex-col gap-2 rounded-ds-lg border-2 border-aviso/40 bg-aviso-suave p-4">
      <h2 className="font-semibold">En este dispositivo hay ventas o carros sin sincronizar</h2>
      {[...porCajero].map(([cajeroId, elementos]) => (
        <div key={cajeroId} className="flex flex-wrap items-center gap-2">
          <span>
            Cajero #{cajeroId}: {elementos.length} {elementos.length === 1 ? 'pendiente' : 'pendientes'}
          </span>
          <Boton onClick={() => void sincronizar(cajeroId)} disabled={ocupado !== null} icono={<IconoSincronizar />}>
            {ocupado === cajeroId ? 'Sincronizando…' : 'Sincronizar como admin'}
          </Boton>
        </div>
      ))}
      {mensaje && <p className="text-sm font-semibold">{mensaje}</p>}
    </section>
  );
}

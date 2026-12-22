import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  formatearFechaHora,
  RechazarVinculoSchema,
  type ClienteApi,
  type CuentaPortalApi,
  type EstadoVinculo,
  type SolicitudVinculoApi,
} from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { Badge } from '../ui/Badge';
import { Boton } from '../ui/Boton';
import { Campo, clasesEntrada } from '../ui/Campo';
import { cx } from '../ui/cx';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoCheck, IconoPersonas } from '../ui/iconos';
import { Modal, ModalConfirmar } from '../ui/Modal';
import { SkeletonTarjetas } from '../ui/Skeleton';

/** Clave de las solicitudes pendientes (la usa también el contador del menú). */
export const CLAVE_VINCULOS_PENDIENTES = ['vinculos', 'PENDIENTE'] as const;

const ETIQUETA_VINCULO: Record<EstadoVinculo, { tono: 'exito' | 'aviso' | 'peligro' | 'neutro'; texto: string }> = {
  VINCULADO: { tono: 'exito', texto: 'Vinculada' },
  PENDIENTE: { tono: 'aviso', texto: 'Pendiente' },
  RECHAZADA: { tono: 'peligro', texto: 'Rechazada' },
  SIN_CLIENTE: { tono: 'neutro', texto: 'Sin ficha' },
};

/** Admin → Clientes → Solicitudes del portal (SPEC-009 §5): aprobar con un cliente existente o rechazar. */
export function SolicitudesPortal() {
  const solicitudes = useQuery({ queryKey: CLAVE_VINCULOS_PENDIENTES, queryFn: () => pedir<SolicitudVinculoApi[]>('/vinculos?estado=PENDIENTE') });
  const [aprobando, setAprobando] = useState<SolicitudVinculoApi | null>(null);
  const [rechazando, setRechazando] = useState<SolicitudVinculoApi | null>(null);

  if (solicitudes.isPending) return <SkeletonTarjetas cantidad={2} />;
  if (solicitudes.isError) return <Aviso tipo="error">{mensajeDeError(solicitudes.error)}</Aviso>;
  if (solicitudes.data.length === 0) {
    return <EstadoVacio icono={<IconoPersonas className="h-10 w-10" />} titulo="Sin solicitudes pendientes" texto="Aquí aparecen los clientes del portal que dicen que ya compran en El Trigal." />;
  }

  return (
    <>
      <ul className="flex flex-col gap-3">
        {solicitudes.data.map((s) => (
          <li key={s.id} className="animate-aparecer flex flex-col gap-3 rounded-ds-lg border border-borde bg-superficie p-4 shadow-ds-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-lg font-semibold break-words">{s.perfil.nombre}</p>
                <p className="text-base text-texto-suave break-words">{s.perfil.nombreTienda}</p>
              </div>
              <span className="text-sm text-texto-suave">{formatearFechaHora(s.creadaEn)}</span>
            </div>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-base">
              <dt className="text-texto-suave">Celular</dt>
              <dd className="tabular-nums">{s.perfil.celular}</dd>
              <dt className="text-texto-suave">Correo</dt>
              <dd className="break-all">{s.perfil.correo ?? '—'}</dd>
              {s.nota && (
                <>
                  <dt className="text-texto-suave">Nota</dt>
                  <dd className="break-words">“{s.nota}”</dd>
                </>
              )}
            </dl>
            <div className="flex flex-wrap gap-2">
              <Boton variante="exito" onClick={() => setAprobando(s)}>
                Aprobar
              </Boton>
              <Boton variante="secundario" onClick={() => setRechazando(s)}>
                Rechazar
              </Boton>
            </div>
          </li>
        ))}
      </ul>
      {aprobando && <ModalAprobar solicitud={aprobando} onCerrar={() => setAprobando(null)} />}
      {rechazando && <ModalRechazar solicitud={rechazando} onCerrar={() => setRechazando(null)} />}
    </>
  );
}

function useResolver(onCerrar: () => void) {
  const qc = useQueryClient();
  return () => {
    onCerrar();
    void qc.invalidateQueries({ queryKey: ['vinculos'] });
    void qc.invalidateQueries({ queryKey: ['cuentas-portal'] });
    void qc.invalidateQueries({ queryKey: ['clientes'] });
  };
}

function ModalAprobar({ solicitud, onCerrar }: { solicitud: SolicitudVinculoApi; onCerrar: () => void }) {
  const listo = useResolver(onCerrar);
  const [texto, setTexto] = useState('');
  const [q, setQ] = useState('');
  const [elegido, setElegido] = useState<{ id: number; nombre: string; celular: string | null } | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => setQ(texto.trim()), 250);
    return () => window.clearTimeout(id);
  }, [texto]);
  const busqueda = useQuery({
    queryKey: ['clientes', 'vincular', q],
    queryFn: () => pedir<ClienteApi[]>(`/clientes?q=${encodeURIComponent(q)}`),
    enabled: q.length >= 2,
  });
  const aprobar = useMutation({
    mutationFn: (clienteId: number) => pedir<{ ok: true }>(`/vinculos/${solicitud.id}/aprobar`, { metodo: 'POST', cuerpo: { clienteId } }),
    onSuccess: listo,
  });

  const opcion = (c: { id: number; nombre: string; celular: string | null }) => (
    <li key={c.id}>
      <button
        type="button"
        onClick={() => setElegido(c)}
        aria-pressed={elegido?.id === c.id}
        className={cx(
          'flex min-h-12 w-full items-center gap-3 rounded-ds-md border-2 px-3 py-2 text-left transition-colors duration-150',
          elegido?.id === c.id ? 'border-acento bg-acento-suave' : 'border-borde bg-superficie hover:bg-superficie-hundida',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold break-words">{c.nombre}</span>
          <span className="block text-sm text-texto-suave tabular-nums">{c.celular ?? 'Sin celular'}</span>
        </span>
        {elegido?.id === c.id && <IconoCheck className="h-5 w-5 animate-pop text-primario" />}
      </button>
    </li>
  );

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={`Vincular a ${solicitud.perfil.nombre}`}
      ancho="md"
      acciones={
        <>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="exito" disabled={!elegido || aprobar.isPending} onClick={() => elegido && aprobar.mutate(elegido.id)}>
            {aprobar.isPending ? 'Vinculando…' : elegido ? `Vincular con ${elegido.nombre}` : 'Elige un cliente'}
          </Boton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {aprobar.isError && <Aviso tipo="error">{mensajeDeError(aprobar.error)}</Aviso>}
        <div className="flex flex-col gap-2">
          <h3 className="text-base font-semibold">Coincidencias sugeridas</h3>
          {solicitud.coincidencias.length === 0 ? (
            <p className="text-base text-texto-suave">No hay clientes con el mismo celular o un nombre parecido.</p>
          ) : (
            <ul className="flex flex-col gap-2">{solicitud.coincidencias.map(opcion)}</ul>
          )}
        </div>
        <Campo etiqueta="Buscar otro cliente">
          <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre, celular o CI/NIT" className={clasesEntrada} />
        </Campo>
        {busqueda.isError && <Aviso tipo="error">{mensajeDeError(busqueda.error)}</Aviso>}
        {busqueda.data && (busqueda.data.length === 0 ? <p className="text-base text-texto-suave">No se encontraron clientes.</p> : <ul className="flex flex-col gap-2">{busqueda.data.map(opcion)}</ul>)}
      </div>
    </Modal>
  );
}

function ModalRechazar({ solicitud, onCerrar }: { solicitud: SolicitudVinculoApi; onCerrar: () => void }) {
  const listo = useResolver(onCerrar);
  const [comentario, setComentario] = useState('');
  const [error, setError] = useState<string | null>(null);
  const rechazar = useMutation({
    mutationFn: (c: string) => pedir<{ ok: true }>(`/vinculos/${solicitud.id}/rechazar`, { metodo: 'POST', cuerpo: { comentario: c } }),
    onSuccess: listo,
    onError: (e) => setError(mensajeDeError(e)),
  });
  function enviar() {
    const r = RechazarVinculoSchema.safeParse({ comentario });
    if (!r.success) {
      setError(r.error.issues[0]?.message ?? 'Datos inválidos');
      return;
    }
    rechazar.mutate(r.data.comentario);
  }
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={`Rechazar a ${solicitud.perfil.nombre}`}
      acciones={
        <>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="peligro" onClick={enviar} disabled={rechazar.isPending}>
            {rechazar.isPending ? 'Rechazando…' : 'Rechazar'}
          </Boton>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && <Aviso tipo="error">{error}</Aviso>}
        <Campo etiqueta="Comentario para el cliente" ayuda="Lo verá en su portal. Podrá registrarse como cliente nuevo o pedirlo otra vez.">
          <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={200} rows={3} placeholder="Ej.: No encontramos tu tienda, escribe cómo te conocen" className={`${clasesEntrada} py-3`} />
        </Campo>
      </div>
    </Modal>
  );
}

/** Admin → Clientes → Cuentas del portal (SPEC-009 §5): lista y activar/desactivar. */
export function CuentasPortal() {
  const qc = useQueryClient();
  const [texto, setTexto] = useState('');
  const [q, setQ] = useState('');
  const [desactivando, setDesactivando] = useState<CuentaPortalApi | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => setQ(texto.trim()), 250);
    return () => window.clearTimeout(id);
  }, [texto]);
  const cuentas = useQuery({
    queryKey: ['cuentas-portal', q],
    queryFn: () => pedir<CuentaPortalApi[]>(`/cuentas-portal${q ? `?buscar=${encodeURIComponent(q)}` : ''}`),
  });
  const cambiar = useMutation({
    mutationFn: (d: { usuarioId: number; activo: boolean }) => pedir<{ ok: true }>(`/cuentas-portal/${d.usuarioId}`, { metodo: 'PATCH', cuerpo: { activo: d.activo } }),
    onSuccess: () => {
      setDesactivando(null);
      void qc.invalidateQueries({ queryKey: ['cuentas-portal'] });
    },
  });

  return (
    <div className="flex flex-col gap-3">
      <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre o correo" className={clasesEntrada} aria-label="Buscar cuenta del portal" />
      {cambiar.isError && <Aviso tipo="error">{mensajeDeError(cambiar.error)}</Aviso>}
      {cuentas.isPending && <SkeletonTarjetas cantidad={3} />}
      {cuentas.isError && <Aviso tipo="error">{mensajeDeError(cuentas.error)}</Aviso>}
      {cuentas.data?.length === 0 && <EstadoVacio icono={<IconoPersonas className="h-10 w-10" />} titulo="Sin cuentas del portal" texto="Cuando un cliente entre con Google, su cuenta aparecerá aquí." />}
      <ul className="flex flex-col gap-2">
        {cuentas.data?.map((c) => (
          <li key={c.usuarioId} className={cx('animate-aparecer flex flex-wrap items-center gap-3 rounded-ds-lg border border-borde bg-superficie p-4 shadow-ds-sm', !c.activo && 'opacity-70')}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold break-words">{c.nombre}</p>
              <p className="text-sm text-texto-suave break-all">{c.correo ?? 'Sin correo'}</p>
              {c.nombreTienda && <p className="text-sm text-texto-suave break-words">{c.nombreTienda}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tono={ETIQUETA_VINCULO[c.vinculo].tono}>{ETIQUETA_VINCULO[c.vinculo].texto}</Badge>
              <Badge tono={c.activo ? 'exito' : 'peligro'}>{c.activo ? 'Activa' : 'Desactivada'}</Badge>
              {c.activo ? (
                <Boton variante="secundario" onClick={() => setDesactivando(c)}>
                  Desactivar
                </Boton>
              ) : (
                <Boton variante="secundario" onClick={() => cambiar.mutate({ usuarioId: c.usuarioId, activo: true })} disabled={cambiar.isPending}>
                  Activar
                </Boton>
              )}
            </div>
          </li>
        ))}
      </ul>
      <ModalConfirmar
        abierto={!!desactivando}
        onCerrar={() => setDesactivando(null)}
        onConfirmar={() => desactivando && cambiar.mutate({ usuarioId: desactivando.usuarioId, activo: false })}
        titulo="Desactivar cuenta del portal"
        mensaje={`${desactivando?.nombre ?? ''} perderá el acceso al portal al instante. Su ficha de cliente y sus compras no cambian.`}
        textoConfirmar="Desactivar"
        peligro
        ocupado={cambiar.isPending}
      />
    </div>
  );
}

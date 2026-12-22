import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatearBs, formatearHora, MENSAJES_SYNC, type ListaReservasCajaApi, type ReservaApi } from '@el-trigal/shared';
import { useCajaLocal } from '../local/CajaLocal';
import { mensajeDeError, pedir } from '../../api/cliente';
import { Aviso } from '../../componentes/Aviso';
import { Badge } from '../../ui/Badge';
import { Boton } from '../../ui/Boton';
import { Campo, clasesEntrada } from '../../ui/Campo';
import { cx } from '../../ui/cx';
import { EstadoVacio } from '../../ui/EstadoVacio';
import { IconoCalendario, IconoCelular, IconoMensaje } from '../../ui/iconos';
import { Modal } from '../../ui/Modal';
import { SelectorSegmentado } from '../../ui/Selector';
import { SkeletonTarjetas } from '../../ui/Skeleton';
import { ESTADO_VISUAL, textoEntrega } from '../../portal/reservas/texto';
import { useAvisosReservas } from '../LayoutCaja';
import { CLAVE_RESUMEN_RESERVAS } from './usarAvisosReservas';

type Vista = 'pendientes' | 'confirmadas' | 'historial' | 'manana';
export const CLAVE_LISTA_RESERVAS = ['caja', 'reservas', 'lista'] as const;
const MOTIVOS = ['No hay pan suficiente', 'Fuera de horario', 'No podemos para esa hora'];

const minutosDesde = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
const hace = (min: number) => (min < 1 ? 'recién' : min < 60 ? `hace ${min} min` : `hace ${Math.floor(min / 60)} h ${min % 60} min`);

/** Caja → Reservas (SPEC-012 §5): atender lo antes posible y confirmar solo lo que de verdad se puede entregar. */
export function PaginaReservasCaja() {
  const avisos = useAvisosReservas();
  const [vista, setVista] = useState<Vista>('pendientes');
  const [, setTic] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setTic((x) => x + 1), 30_000); // "hace N min" se actualiza
    return () => window.clearInterval(t);
  }, []);
  const lista = useQuery({
    queryKey: [...CLAVE_LISTA_RESERVAS, vista],
    queryFn: () => pedir<ListaReservasCajaApi>(`/caja/reservas?vista=${vista}`),
    refetchInterval: 15_000,
  });
  const [confirmando, setConfirmando] = useState<ReservaApi | null>(null);
  const [rechazando, setRechazando] = useState<ReservaApi | null>(null);

  const pendientes = avisos?.pendientes ?? 0;
  const { enLinea } = useCajaLocal(); // SPEC-015 §5: las reservas necesitan conexión
  const manana = lista.data?.manana ?? 0;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="animate-entrar text-3xl font-bold">Reservas</h1>
        {avisos && (
          <button type="button" role="switch" aria-checked={avisos.sonido} onClick={avisos.alternarSonido} className="flex min-h-12 items-center gap-2 rounded-ds-md px-2 font-semibold">
            <span className={cx('relative h-7 w-12 rounded-full transition-colors duration-150', avisos.sonido ? 'bg-exito' : 'bg-borde-control')}>
              <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-superficie shadow-ds-sm transition-transform duration-150', avisos.sonido ? 'translate-x-6' : 'translate-x-1')} />
            </span>
            Sonido {avisos.sonido ? 'activado' : 'apagado'}
          </button>
        )}
      </div>

      {!enLinea && <Aviso tipo="aviso">{MENSAJES_SYNC.necesitaConexion}: confirmar, rechazar o entregar reservas vuelve a funcionar al recuperar la conexión.</Aviso>}
      <fieldset disabled={!enLinea} className="contents">
      {/* Disponible por tipo para decidir rápido */}
      {lista.data && vista !== 'manana' && (
        <ul className="flex flex-wrap gap-2" aria-label="Pan de hoy">
          {lista.data.disponible.map((d) => (
            <li key={d.tipoPanId} className="rounded-ds-md border border-borde bg-superficie px-3 py-2 text-base shadow-ds-sm">
              <span className="font-semibold">{d.nombre}:</span> quedan <span className="font-bold tabular-nums">{d.queda}</span>
              {d.confirmado > 0 && <span className="text-texto-suave"> · confirmado {d.confirmado}</span>}
            </li>
          ))}
        </ul>
      )}
      {avisos?.faltantes.map((f) => (
        <Aviso key={f.tipoPanId} tipo="aviso">
          Faltan {f.faltan} panes {f.nombre.replace(/^pan\s+/i, '').toLowerCase()} para cubrir las reservas confirmadas de hoy
        </Aviso>
      ))}

      <SelectorSegmentado
        etiqueta="Reservas"
        valor={vista}
        onCambiar={setVista}
        opciones={[
          { valor: 'pendientes', texto: pendientes > 0 ? `Pendientes (${pendientes})` : 'Pendientes' },
          { valor: 'confirmadas', texto: 'Confirmadas' },
          { valor: 'historial', texto: 'Historial' },
          { valor: 'manana', texto: manana > 0 ? `Mañana (${manana})` : 'Mañana' },
        ]}
      />

      {lista.isPending && <SkeletonTarjetas cantidad={3} />}
      {lista.isError && <Aviso tipo="error">{mensajeDeError(lista.error)}</Aviso>}
      {lista.data?.reservas.length === 0 && (
        <EstadoVacio
          icono={<IconoCalendario className="h-10 w-10" />}
          titulo={vista === 'pendientes' ? 'No hay reservas por atender' : vista === 'confirmadas' ? 'No hay reservas confirmadas' : vista === 'manana' ? 'Sin reservas para mañana' : 'Sin movimientos hoy'}
          texto={vista === 'pendientes' ? 'Cuando un cliente reserve, sonará y aparecerá aquí.' : undefined}
        />
      )}
      <ul className="grid gap-3 lg:grid-cols-2">
        {lista.data?.reservas.map((r) => (
          <TarjetaReserva key={r.id} r={r} vista={vista} recordatorioMin={avisos?.recordatorioMin ?? 5} onConfirmar={() => setConfirmando(r)} onRechazar={() => setRechazando(r)} />
        ))}
      </ul>
      </fieldset>

      {confirmando && <ModalConfirmarReserva r={confirmando} onCerrar={() => setConfirmando(null)} />}
      {rechazando && <ModalRechazarReserva r={rechazando} onCerrar={() => setRechazando(null)} />}
    </section>
  );
}

function useRefrescar() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: CLAVE_LISTA_RESERVAS });
    void qc.invalidateQueries({ queryKey: CLAVE_RESUMEN_RESERVAS });
  };
}

function TarjetaReserva({ r, vista, recordatorioMin, onConfirmar, onRechazar }: { r: ReservaApi; vista: Vista; recordatorioMin: number; onConfirmar: () => void; onRechazar: () => void }) {
  const navegar = useNavigate();
  const refrescar = useRefrescar();
  const [error, setError] = useState<string | null>(null);
  const noVino = useMutation({
    mutationFn: () => pedir<ReservaApi>(`/caja/reservas/${r.id}/no-vino`, { metodo: 'POST' }),
    onSuccess: refrescar,
    onError: (e) => setError(mensajeDeError(e)),
  });
  const espera = minutosDesde(r.creadaEn);
  const tarde = r.estado === 'PENDIENTE' && espera >= recordatorioMin;
  const limitePasado = new Date(r.limiteEn).getTime() < Date.now();
  const celular = r.cliente?.celular?.replace(/\D/g, '').slice(-8) ?? null;
  const visual = ESTADO_VISUAL[r.estado];

  return (
    <li className={cx('animate-entrar flex flex-col gap-3 rounded-ds-lg border-2 bg-superficie p-4 shadow-ds-sm', tarde ? 'border-aviso' : r.estado === 'CONFIRMADA' ? 'border-exito/40' : 'border-borde')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xl font-bold break-words">{r.cliente?.nombre}</p>
          <p className="text-sm text-texto-suave">
            Pidió {hace(espera)} · retiro {r.hora} · límite {formatearHora(r.limiteEn)}
          </p>
        </div>
        {tarde ? (
          <Badge tono="aviso">Esperando respuesta {hace(espera)}</Badge>
        ) : (
          <Badge tono={visual.tono}>{r.estado === 'CONFIRMADA' ? (r.listoA ? `Listo a las ${r.listoA}` : 'Confirmada') : visual.texto}</Badge>
        )}
      </div>

      <ul className="text-lg">
        {r.lineas.map((l) => (
          <li key={l.tipoPanId}>
            <span className="font-semibold">{l.nombre}:</span> {textoEntrega(l.cantidad, l.panesEntregados)}
            {l.cantidadPedida !== null && <span className="text-texto-suave"> (pidió {l.cantidadPedida})</span>}
          </li>
        ))}
      </ul>
      <p className="text-base">
        ≈ <span className="font-semibold">{formatearBs(r.estimadoVigenteCentavos ?? r.montoEstimadoCentavos)}</span> <span className="text-texto-suave">con el precio de hoy</span>
      </p>
      {r.nota && <p className="rounded-ds-md bg-superficie-hundida px-3 py-2 text-base">“{r.nota}”</p>}
      {r.notaCajera && <p className="text-sm text-texto-suave">Nota de la caja: {r.notaCajera}</p>}
      {r.motivo && <p className="text-sm text-texto-suave">Motivo: {r.motivo}</p>}
      {r.atendidaPor && r.estado !== 'PENDIENTE' && <p className="text-sm text-texto-suave">Atendió: {r.atendidaPor}</p>}
      {error && <Aviso tipo="error">{error}</Aviso>}

      <div className="flex flex-wrap gap-2">
        {celular && (
          <>
            <a href={`tel:${celular}`} className="flex min-h-12 items-center gap-1.5 rounded-ds-md border border-borde-control px-3 font-semibold" aria-label={`Llamar a ${r.cliente?.nombre}`}>
              <IconoCelular /> Llamar
            </a>
            <a href={`https://wa.me/591${celular}`} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center gap-1.5 rounded-ds-md border border-borde-control px-3 font-semibold" aria-label={`WhatsApp a ${r.cliente?.nombre}`}>
              <IconoMensaje /> WhatsApp
            </a>
          </>
        )}
        {vista === 'pendientes' && r.estado === 'PENDIENTE' && (
          <>
            <Boton variante="exito" tamano="lg" onClick={onConfirmar}>
              Confirmar
            </Boton>
            <Boton variante="secundario" tamano="lg" onClick={onRechazar}>
              Rechazar
            </Boton>
          </>
        )}
        {(r.estado === 'CONFIRMADA' || (vista === 'confirmadas' && r.estado === 'VENCIDA')) && vista !== 'manana' && (
          <>
            <Boton tamano="lg" onClick={() => navegar('/caja/vender', { state: { reserva: r } })}>
              Entregar
            </Boton>
            {limitePasado && (
              <Boton variante="secundario" tamano="lg" disabled={noVino.isPending} onClick={() => noVino.mutate()}>
                No vino
              </Boton>
            )}
          </>
        )}
      </div>
    </li>
  );
}

function horaMas(minutos: number): string {
  return formatearHora(new Date(Date.now() + minutos * 60_000));
}

function ModalConfirmarReserva({ r, onCerrar }: { r: ReservaApi; onCerrar: () => void }) {
  const refrescar = useRefrescar();
  const [cuando, setCuando] = useState<'ahora' | 'tanda'>('ahora');
  const [listoA, setListoA] = useState(horaMas(30));
  const [conCambios, setConCambios] = useState(false);
  const [cantidades, setCantidades] = useState<Record<number, string>>(Object.fromEntries(r.lineas.map((l) => [l.tipoPanId, String(l.cantidad)])));
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);

  const confirmar = useMutation({
    mutationFn: () =>
      pedir<ReservaApi>(`/caja/reservas/${r.id}/confirmar`, {
        metodo: 'POST',
        cuerpo: {
          ...(cuando === 'tanda' ? { listoA } : {}),
          ...(conCambios ? { lineas: r.lineas.map((l) => ({ tipoPanId: l.tipoPanId, cantidad: Number(cantidades[l.tipoPanId]) })) } : {}),
          ...(nota.trim() ? { nota: nota.trim() } : {}),
        },
      }),
    onSuccess: () => {
      refrescar();
      onCerrar();
    },
    onError: (e) => {
      setError(mensajeDeError(e));
      refrescar();
    },
  });

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={`Confirmar a ${r.cliente?.nombre ?? 'cliente'}`}
      acciones={
        <>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="exito" onClick={() => confirmar.mutate()} disabled={confirmar.isPending}>
            {confirmar.isPending ? 'Confirmando…' : 'Confirmar'}
          </Boton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-base">
          {r.lineas.map((l) => `${l.nombre}: ${textoEntrega(l.cantidad, l.panesEntregados)}`).join(' · ')} · retiro {r.hora}
        </p>
        <SelectorSegmentado
          etiqueta="¿Cuándo está listo?"
          valor={cuando}
          onCambiar={setCuando}
          opciones={[
            { valor: 'ahora', texto: 'Listo ahora' },
            { valor: 'tanda', texto: 'Siguiente tanda' },
          ]}
        />
        {cuando === 'tanda' && (
          <div className="animate-aparecer flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              {[15, 30, 60].map((m) => (
                <button key={m} type="button" onClick={() => setListoA(horaMas(m))} className="min-h-12 flex-1 rounded-full border border-borde-control px-3 font-semibold hover:bg-superficie-hundida">
                  +{m === 60 ? '1 h' : `${m} min`}
                </button>
              ))}
            </div>
            <Campo etiqueta="Listo a las" ayuda={`No puede pasar la hora límite (${formatearHora(r.limiteEn)}).`}>
              <input type="time" value={listoA} onChange={(e) => setListoA(e.target.value)} className={clasesEntrada} />
            </Campo>
          </div>
        )}
        <button type="button" role="switch" aria-checked={conCambios} onClick={() => setConCambios((x) => !x)} className="flex min-h-12 items-center gap-3 self-start font-semibold">
          <span className={cx('relative h-7 w-12 rounded-full transition-colors duration-150', conCambios ? 'bg-primario' : 'bg-borde-control')}>
            <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-superficie shadow-ds-sm transition-transform duration-150', conCambios ? 'translate-x-6' : 'translate-x-1')} />
          </span>
          Confirmar con cambios (menos pan)
        </button>
        {conCambios && (
          <div className="animate-aparecer grid gap-3 sm:grid-cols-2">
            {r.lineas.map((l) => (
              <Campo key={l.tipoPanId} etiqueta={`${l.nombre} (pidió ${l.cantidadPedida ?? l.cantidad})`} ayuda="Solo se puede bajar">
                <input
                  value={cantidades[l.tipoPanId]}
                  onChange={(e) => setCantidades((c) => ({ ...c, [l.tipoPanId]: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                  inputMode="numeric"
                  className={clasesEntrada}
                />
              </Campo>
            ))}
          </div>
        )}
        <Campo etiqueta="Nota para el cliente (opcional)">
          <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={120} placeholder="Ej.: Sale en el carro de las 8:30" className={clasesEntrada} />
        </Campo>
        {error && <Aviso tipo="error">{error}</Aviso>}
      </div>
    </Modal>
  );
}

function ModalRechazarReserva({ r, onCerrar }: { r: ReservaApi; onCerrar: () => void }) {
  const refrescar = useRefrescar();
  const [motivo, setMotivo] = useState<string | null>(null);
  const [otro, setOtro] = useState('');
  const [error, setError] = useState<string | null>(null);
  const texto = motivo === 'Otro' ? otro.trim() : motivo;
  const rechazar = useMutation({
    mutationFn: () => pedir<ReservaApi>(`/caja/reservas/${r.id}/rechazar`, { metodo: 'POST', cuerpo: { motivo: texto } }),
    onSuccess: () => {
      refrescar();
      onCerrar();
    },
    onError: (e) => {
      setError(mensajeDeError(e));
      refrescar();
    },
  });
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={`Rechazar a ${r.cliente?.nombre ?? 'cliente'}`}
      acciones={
        <>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="peligro" disabled={!texto || rechazar.isPending} onClick={() => rechazar.mutate()}>
            {rechazar.isPending ? 'Rechazando…' : 'Rechazar'}
          </Boton>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-base text-texto-suave">El cliente verá el motivo en su portal.</p>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Motivo">
          {[...MOTIVOS, 'Otro'].map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={motivo === m}
              onClick={() => setMotivo(m)}
              className={cx('min-h-12 rounded-ds-md border-2 px-4 text-left font-semibold transition-colors duration-150', motivo === m ? 'border-primario bg-acento-suave' : 'border-borde hover:bg-superficie-hundida')}
            >
              {m}
            </button>
          ))}
        </div>
        {motivo === 'Otro' && (
          <Campo etiqueta="Escribe el motivo">
            <input value={otro} onChange={(e) => setOtro(e.target.value)} maxLength={200} className={clasesEntrada} autoFocus />
          </Campo>
        )}
        {error && <Aviso tipo="error">{error}</Aviso>}
      </div>
    </Modal>
  );
}

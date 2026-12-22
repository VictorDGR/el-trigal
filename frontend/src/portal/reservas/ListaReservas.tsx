import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatearBs, type ReservaApi } from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../../api/cliente';
import { Aviso } from '../../componentes/Aviso';
import { Badge } from '../../ui/Badge';
import { Boton } from '../../ui/Boton';
import { cx } from '../../ui/cx';
import { IconoCheck } from '../../ui/iconos';
import { ModalConfirmar } from '../../ui/Modal';
import { SkeletonTarjetas } from '../../ui/Skeleton';
import { ESTADO_VISUAL, etiquetaFecha, textoEntrega } from './texto';

export const CLAVE_MIS_RESERVAS = ['portal', 'reservas'] as const;

/** Reservas del cliente (SPEC-011 §8): estado muy visible; se refresca cada 30 s y celebra al confirmarse. */
export function ListaReservas({ filtro, vacio }: { filtro: 'activas' | 'historial'; vacio: React.ReactNode }) {
  const qc = useQueryClient();
  const reservas = useQuery({
    queryKey: [...CLAVE_MIS_RESERVAS, filtro],
    queryFn: () => pedir<ReservaApi[]>(`/portal/reservas?estado=${filtro}`),
    refetchInterval: filtro === 'activas' ? 30_000 : false,
  });
  const [cancelando, setCancelando] = useState<ReservaApi | null>(null);
  const cancelar = useMutation({
    mutationFn: (id: number) => pedir<ReservaApi>(`/portal/reservas/${id}/cancelar`, { metodo: 'POST' }),
    onSuccess: () => {
      setCancelando(null);
      void qc.invalidateQueries({ queryKey: CLAVE_MIS_RESERVAS });
      void qc.invalidateQueries({ queryKey: ['publico', 'pan'] });
    },
    onError: () => setCancelando(null),
  });

  // Reservas que acaban de pasar de Pendiente a Confirmada mientras el cliente miraba.
  const anteriores = useRef(new Map<number, string>());
  const [recien, setRecien] = useState<Set<number>>(new Set());
  useEffect(() => {
    if (!reservas.data) return;
    const nuevas = new Set<number>();
    for (const r of reservas.data) {
      if (anteriores.current.get(r.id) === 'PENDIENTE' && r.estado === 'CONFIRMADA') nuevas.add(r.id);
      anteriores.current.set(r.id, r.estado);
    }
    if (nuevas.size > 0) setRecien((s) => new Set([...s, ...nuevas]));
  }, [reservas.data]);

  if (reservas.isPending) return <SkeletonTarjetas cantidad={2} />;
  if (reservas.isError) return <Aviso tipo="error">{mensajeDeError(reservas.error)}</Aviso>;
  if (reservas.data.length === 0) return <>{vacio}</>;

  return (
    <>
      {cancelar.isError && <Aviso tipo="error">{mensajeDeError(cancelar.error)}</Aviso>}
      <ul className="flex flex-col gap-3">
        {reservas.data.map((r) => {
          const visual = ESTADO_VISUAL[r.estado];
          const final = !['PENDIENTE', 'CONFIRMADA'].includes(r.estado);
          return (
            <li
              key={r.id}
              className={cx(
                'flex flex-col gap-3 rounded-ds-lg border bg-superficie p-4 shadow-ds-sm',
                r.estado === 'CONFIRMADA' ? 'border-exito/40' : r.estado === 'PENDIENTE' ? 'border-aviso/40' : 'border-borde',
                final && 'opacity-75',
                recien.has(r.id) && 'animate-pop',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-bold">
                    {etiquetaFecha(r.fechaRetiro)} · {r.hora}
                  </p>
                  <p className="text-sm text-texto-suave">≈ {formatearBs(r.montoEstimadoCentavos)} · el precio final es el del momento de cobrar</p>
                </div>
                <Badge
                  tono={visual.tono}
                  icono={
                    r.estado === 'PENDIENTE' ? (
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-aviso opacity-60 motion-reduce:animate-none" />
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-aviso" />
                      </span>
                    ) : r.estado === 'CONFIRMADA' ? (
                      <IconoCheck className="h-4 w-4" animado={recien.has(r.id)} />
                    ) : undefined
                  }
                >
                  {recien.has(r.id) ? '¡Confirmada!' : visual.texto}
                </Badge>
              </div>
              <ul className="text-base">
                {r.lineas.map((l) => (
                  <li key={l.tipoPanId}>
                    <span className="font-semibold">{l.nombre}:</span> {textoEntrega(l.cantidad, l.panesEntregados)}
                    {l.cantidadPedida !== null && <span className="text-texto-suave"> · {l.cantidad} de {l.cantidadPedida} que pediste</span>}
                  </li>
                ))}
              </ul>
              {r.estado === 'PENDIENTE' && <p className="text-base text-texto-suave">La cajera revisará que tu pan esté listo y la confirmará. Te avisamos aquí.</p>}
              {r.estado === 'CONFIRMADA' && r.confirmadaConCambios && (
                <Aviso tipo="aviso">Confirmada con cambios: la panadería no tenía todo lo que pediste. Si no te sirve, puedes cancelarla.</Aviso>
              )}
              {r.estado === 'CONFIRMADA' && (
                <p className="text-base font-semibold text-exito">
                  {r.listoA ? `Tu pan sale a las ${r.listoA}. ` : ''}Pasa a recogerla a las {r.hora}.
                </p>
              )}
              {r.notaCajera && <p className="text-base">Nota de la panadería: “{r.notaCajera}”</p>}
              {r.estado === 'RECHAZADA' && r.motivo && <Aviso tipo="error">Motivo: {r.motivo}</Aviso>}
              {r.nota && <p className="text-sm text-texto-suave">Tu nota: “{r.nota}”</p>}
              {r.puedeCancelar && (
                <div>
                  <Boton variante="secundario" onClick={() => setCancelando(r)}>
                    Cancelar reserva
                  </Boton>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <ModalConfirmar
        abierto={!!cancelando}
        onCerrar={() => setCancelando(null)}
        onConfirmar={() => cancelando && cancelar.mutate(cancelando.id)}
        titulo="Cancelar reserva"
        mensaje={cancelando ? `Tu reserva de ${etiquetaFecha(cancelando.fechaRetiro).toLowerCase()} a las ${cancelando.hora} se cancelará y el pan quedará libre para otros.` : ''}
        textoConfirmar="Cancelar reserva"
        peligro
        ocupado={cancelar.isPending}
      />
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ConfiguracionReservasSchema,
  fechaNegocio,
  formatearBs,
  type ConfiguracionReservas,
  type PanesPublicosApi,
  type ReservaApi,
} from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { Badge } from '../ui/Badge';
import { Boton } from '../ui/Boton';
import { Campo, clasesEntrada } from '../ui/Campo';
import { cx } from '../ui/cx';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoCalendario, IconoCheck } from '../ui/iconos';
import { SelectorSegmentado } from '../ui/Selector';
import { Skeleton, SkeletonTarjetas } from '../ui/Skeleton';
import { ESTADO_VISUAL, textoEntrega } from '../portal/reservas/texto';

const CLAVE_CONFIG = ['reservas', 'configuracion'] as const;

/** Admin → Reservas (SPEC-011 §8): límites y lista del día (las acciones de mostrador son de SPEC-012). */
export function PaginaReservasAdmin() {
  const [pestana, setPestana] = useState<'dia' | 'limites'>('dia');
  return (
    <section className="flex flex-col gap-4">
      <h1 className="animate-entrar text-3xl font-bold">Reservas</h1>
      <SelectorSegmentado
        etiqueta="Sección de reservas"
        valor={pestana}
        onCambiar={setPestana}
        opciones={[
          { valor: 'dia', texto: 'Reservas del día' },
          { valor: 'limites', texto: 'Límites' },
        ]}
      />
      <div key={pestana} className="animate-aparecer">
        {pestana === 'dia' ? <ListaDelDia /> : <Limites />}
      </div>
    </section>
  );
}

function ListaDelDia() {
  const [fecha, setFecha] = useState(fechaNegocio());
  const reservas = useQuery({ queryKey: ['reservas', 'admin', fecha], queryFn: () => pedir<ReservaApi[]>(`/reservas?fecha=${fecha}`), refetchInterval: 30_000 });
  const totales = (reservas.data ?? [])
    .filter((r) => r.estado === 'PENDIENTE' || r.estado === 'CONFIRMADA')
    .flatMap((r) => r.lineas)
    .reduce<Record<string, number>>((t, l) => ({ ...t, [l.nombre]: (t[l.nombre] ?? 0) + l.panesEntregados }), {});
  return (
    <div className="flex flex-col gap-3">
      <div className="sm:max-w-xs">
        <Campo etiqueta="Día de retiro">
          <input type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} className={clasesEntrada} />
        </Campo>
      </div>
      {Object.keys(totales).length > 0 && (
        <p className="text-base">
          <span className="font-semibold">Reservado (activas):</span> {Object.entries(totales).map(([n, p]) => `${n} ${p}`).join(' · ')}
        </p>
      )}
      {reservas.isPending && <SkeletonTarjetas cantidad={3} />}
      {reservas.isError && <Aviso tipo="error">{mensajeDeError(reservas.error)}</Aviso>}
      {reservas.data?.length === 0 && <EstadoVacio icono={<IconoCalendario className="h-10 w-10" />} titulo="Sin reservas para ese día" />}
      <ul className="flex flex-col gap-2">
        {reservas.data?.map((r) => (
          <li key={r.id} className={cx('flex flex-wrap items-start gap-3 rounded-ds-lg border border-borde bg-superficie p-4 shadow-ds-sm', !['PENDIENTE', 'CONFIRMADA'].includes(r.estado) && 'opacity-75')}>
            <span className="w-14 text-xl font-bold tabular-nums">{r.hora}</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold break-words">{r.cliente?.nombre}</p>
              <p className="text-base">{r.lineas.map((l) => `${l.nombre}: ${textoEntrega(l.cantidad, l.panesEntregados)}`).join(' · ')}</p>
              <p className="text-sm text-texto-suave">≈ {formatearBs(r.montoEstimadoCentavos)}{r.nota ? ` · “${r.nota}”` : ''}{r.motivo ? ` · Motivo: ${r.motivo}` : ''}</p>
            </div>
            <Badge tono={ESTADO_VISUAL[r.estado].tono}>{r.estado === 'CONFIRMADA' ? 'Confirmada' : ESTADO_VISUAL[r.estado].texto}</Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}

const CAMPOS: { clave: Exclude<keyof ConfiguracionReservas, 'reservasActivas' | 'reservaCupoFuturo'>; etiqueta: string; ayuda: string }[] = [
  { clave: 'reservaMaxPanes', etiqueta: 'Máximo de panes por reserva', ayuda: 'Panes pagados, sumando todos los tipos (1 a 2000).' },
  { clave: 'reservaDiasMaximos', etiqueta: 'Días hacia adelante', ayuda: '0 = solo hoy; 1 = hoy y mañana; hasta 3.' },
  { clave: 'reservaAnticipacionMin', etiqueta: 'Anticipación mínima (minutos)', ayuda: 'Tiempo mínimo entre la reserva y la hora de retiro.' },
  { clave: 'reservaToleranciaMin', etiqueta: 'Tolerancia para retirar (minutos)', ayuda: 'Pasada la hora de retiro + tolerancia, la reserva vence.' },
  { clave: 'reservaCancelarHastaMin', etiqueta: 'El cliente cancela hasta (minutos antes)', ayuda: 'Para reservas ya confirmadas.' },
  { clave: 'reservaMaxActivasPorDia', etiqueta: 'Reservas activas por cliente y día', ayuda: 'De 1 a 10.' },
  { clave: 'reservaRecordatorioMin', etiqueta: 'Recordatorio en la caja (minutos)', ayuda: 'Si una reserva sigue pendiente este tiempo, la caja vuelve a sonar cada minuto (1 a 60).' },
];

function Limites() {
  const qc = useQueryClient();
  const config = useQuery({ queryKey: CLAVE_CONFIG, queryFn: () => pedir<ConfiguracionReservas>('/reservas/configuracion') });
  const tipos = useQuery({ queryKey: ['publico', 'pan'], queryFn: () => pedir<PanesPublicosApi>('/publico/pan', { conSesion: false }) });
  const [datos, setDatos] = useState<Record<string, string | boolean | Record<string, string>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const espera = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(espera.current), []);
  useEffect(() => {
    if (config.data && !datos) {
      const c = config.data;
      setDatos({
        ...Object.fromEntries(CAMPOS.map((f) => [f.clave, String(c[f.clave])])),
        reservasActivas: c.reservasActivas,
        reservaCupoFuturo: Object.fromEntries(Object.entries(c.reservaCupoFuturo).map(([k, v]) => [k, String(v)])),
      });
    }
  }, [config.data, datos]);

  const guardar = useMutation({
    mutationFn: (d: ConfiguracionReservas) => pedir<ConfiguracionReservas>('/reservas/configuracion', { metodo: 'PUT', cuerpo: d }),
    onSuccess: (r) => {
      qc.setQueryData(CLAVE_CONFIG, r);
      setGuardado(true);
      window.clearTimeout(espera.current);
      espera.current = window.setTimeout(() => setGuardado(false), 1200);
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  if (config.isPending || !datos) return <Skeleton className="h-96 rounded-ds-xl" />;
  if (config.isError) return <Aviso tipo="error">{mensajeDeError(config.error)}</Aviso>;
  const cupo = datos.reservaCupoFuturo as Record<string, string>;

  function enviar() {
    setError(null);
    const r = ConfiguracionReservasSchema.safeParse({
      ...Object.fromEntries(CAMPOS.map((f) => [f.clave, Number(datos![f.clave])])),
      reservasActivas: datos!.reservasActivas,
      reservaCupoFuturo: Object.fromEntries(Object.entries(cupo).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)])),
    });
    if (!r.success) {
      setError(r.error.issues[0]?.message ?? 'Revisa los datos');
      return;
    }
    guardar.mutate(r.data);
  }

  return (
    <div className="flex flex-col gap-4 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm">
      <button
        type="button"
        role="switch"
        aria-checked={datos.reservasActivas as boolean}
        onClick={() => setDatos((d) => ({ ...d!, reservasActivas: !d!.reservasActivas }))}
        className="flex min-h-12 items-center gap-3 self-start font-semibold"
      >
        <span className={cx('relative h-7 w-12 rounded-full transition-colors duration-150', datos.reservasActivas ? 'bg-exito' : 'bg-borde-control')}>
          <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-superficie shadow-ds-sm transition-transform duration-150', datos.reservasActivas ? 'translate-x-6' : 'translate-x-1')} />
        </span>
        {datos.reservasActivas ? 'Reservas activas' : 'Reservas pausadas'}
      </button>
      <div className="grid gap-4 sm:grid-cols-2">
        {CAMPOS.map((f) => (
          <Campo key={f.clave} etiqueta={f.etiqueta} ayuda={f.ayuda}>
            <input value={datos[f.clave] as string} onChange={(e) => setDatos((d) => ({ ...d!, [f.clave]: e.target.value.replace(/\D/g, '').slice(0, 4) }))} inputMode="numeric" className={clasesEntrada} />
          </Campo>
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Cupo diario para días futuros</h2>
        <p className="text-sm text-texto-suave">Para mañana todavía no hay carros: este es el máximo de panes (con yapa) que se pueden reservar por tipo. Vacío = no se reserva a futuro.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {tipos.data?.tipos.map((t) => (
            <Campo key={t.id} etiqueta={t.nombre}>
              <input value={cupo[String(t.id)] ?? ''} onChange={(e) => setDatos((d) => ({ ...d!, reservaCupoFuturo: { ...cupo, [String(t.id)]: e.target.value.replace(/\D/g, '').slice(0, 4) } }))} inputMode="numeric" className={clasesEntrada} />
            </Campo>
          ))}
        </div>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <Boton tamano="lg" variante={guardado ? 'exito' : 'primario'} onClick={enviar} disabled={guardar.isPending} icono={guardado ? <IconoCheck animado /> : undefined}>
        {guardar.isPending ? 'Guardando…' : guardado ? 'Guardado' : 'Guardar límites'}
      </Boton>
    </div>
  );
}

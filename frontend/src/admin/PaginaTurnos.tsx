import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  FiltroTurnosSchema,
  formatearBs,
  formatearFechaHora,
  type CajeroAdmin,
  type TurnoAdminApi,
} from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { Diferencia } from '../componentes/Diferencia';
import { Fila } from '../componentes/Fila';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoReloj } from '../ui/iconos';
import { SkeletonTarjetas } from '../ui/Skeleton';
import { BOTON_SECUNDARIO, Campo, ENTRADA } from '../componentes/Formulario';

/** Admin → Turnos: todos los turnos con su arqueo, filtrables por fecha de apertura y cajero. */
export function PaginaTurnos() {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [cajeroId, setCajeroId] = useState('');

  const filtro = FiltroTurnosSchema.safeParse({
    desde: desde || undefined,
    hasta: hasta || undefined,
    cajeroId: cajeroId || undefined,
  });
  const parametros = new URLSearchParams(
    Object.entries({ desde, hasta, cajeroId }).filter(([, v]) => v !== ''),
  ).toString();

  const cajeros = useQuery({ queryKey: ['cajeros-admin'], queryFn: () => pedir<CajeroAdmin[]>('/usuarios/cajeros') });
  const turnos = useQuery({
    queryKey: ['turnos-admin', parametros],
    queryFn: () => pedir<TurnoAdminApi[]>(`/turnos${parametros ? `?${parametros}` : ''}`),
    enabled: filtro.success,
  });

  return (
    <section className="flex flex-col gap-4">
      <h1 className="animate-entrar text-3xl font-bold">Turnos</h1>

      <div className="grid grid-cols-1 gap-3 rounded-ds-xl border border-borde bg-superficie p-4 shadow-ds-sm sm:grid-cols-3">
        <Campo etiqueta="Desde">
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={ENTRADA} />
        </Campo>
        <Campo etiqueta="Hasta">
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={ENTRADA} />
        </Campo>
        <Campo etiqueta="Cajero">
          <select value={cajeroId} onChange={(e) => setCajeroId(e.target.value)} className={ENTRADA}>
            <option value="">Todos</option>
            {cajeros.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
                {c.activo ? '' : ' (inactivo)'}
              </option>
            ))}
          </select>
        </Campo>
        {(desde || hasta || cajeroId) && (
          <button
            type="button"
            onClick={() => {
              setDesde('');
              setHasta('');
              setCajeroId('');
            }}
            className={`${BOTON_SECUNDARIO} sm:col-span-3`}
          >
            Quitar filtros
          </button>
        )}
      </div>

      {!filtro.success && <Aviso tipo="error">{filtro.error.issues[0]?.message}</Aviso>}
      {filtro.success && turnos.isPending && <p className="text-lg text-texto-suave">Cargando…</p>}
      {turnos.isError && <Aviso tipo="error">{mensajeDeError(turnos.error)}</Aviso>}
      {turnos.isPending && filtro.success && <SkeletonTarjetas />}
      {turnos.data?.length === 0 && <EstadoVacio icono={<IconoReloj />} titulo="No hay turnos con estos filtros" texto="Prueba con otras fechas o con otro cajero." />}

      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {turnos.data?.map((t) => <TarjetaTurno key={t.id} turno={t} />)}
      </ul>
    </section>
  );
}

function TarjetaTurno({ turno: t }: { turno: TurnoAdminApi }) {
  const abierto = t.estado === 'ABIERTO';
  return (
    <li className="animate-aparecer flex flex-col gap-2 rounded-ds-lg border border-borde bg-superficie p-4 shadow-ds-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-xl font-semibold break-words">{t.cajeroNombre}</span>
        <span
          className={`rounded-full px-3 py-1 text-sm font-semibold ${
            abierto ? 'bg-aviso-suave text-aviso' : 'bg-superficie-hundida text-texto-suave'
          }`}
        >
          {abierto ? 'Abierto' : 'Cerrado'}
        </span>
      </div>
      <div className="divide-y divide-borde rounded-ds-md bg-superficie-hundida px-3">
        <Fila etiqueta="Apertura" valor={formatearFechaHora(t.abiertoEn)} />
        <Fila etiqueta="Cierre" valor={t.cerradoEn ? formatearFechaHora(t.cerradoEn) : '—'} />
        <Fila etiqueta="Efectivo inicial" valor={formatearBs(t.efectivoInicialCentavos)} />
        <Fila etiqueta="Esperado" valor={t.efectivoEsperadoCentavos === null ? '—' : formatearBs(t.efectivoEsperadoCentavos)} />
        <Fila etiqueta="Contado" valor={t.efectivoContadoCentavos === null ? '—' : formatearBs(t.efectivoContadoCentavos)} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-lg text-texto-suave">Diferencia</span>
        {t.diferenciaCentavos === null ? <span className="text-lg">—</span> : <Diferencia centavos={t.diferenciaCentavos} />}
      </div>
      {t.observacionCierre && <p className="text-base text-texto-suave">“{t.observacionCierre}”</p>}
    </li>
  );
}

import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { fechaNegocio, formatearBs, formatearFechaHora, type ResumenDiaApi, type TurnoAdminApi } from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { Diferencia } from '../componentes/Diferencia';
import { Campo, ENTRADA } from '../componentes/Formulario';
import { TarjetasStock } from '../componentes/TarjetasStock';
import { Skeleton, SkeletonTarjetas } from '../ui/Skeleton';

function Cifra({ titulo, valor, destacado = false }: { titulo: string; valor: string; destacado?: boolean }) {
  return (
    <div className={`animate-entrar min-w-0 rounded-ds-lg border shadow-ds-sm p-3 sm:p-4 ${destacado ? 'border-primario bg-acento-suave' : 'border-borde bg-superficie'}`}>
      <div className="text-base text-texto-suave">{titulo}</div>
      <div className={`font-bold whitespace-nowrap tabular-nums ${destacado ? 'text-xl text-primario sm:text-3xl' : 'text-xl sm:text-2xl'}`}>{valor}</div>
    </div>
  );
}

/** Inicio del admin (SPEC-007 §2): totales, stock, pendientes y turnos del día elegido. */
export function InicioAdmin() {
  const hoy = fechaNegocio();
  const [fecha, setFecha] = useState(hoy);
  const resumen = useQuery({ queryKey: ['resumen-dia', fecha], queryFn: () => pedir<ResumenDiaApi>(`/admin/resumen?fecha=${fecha}`) });
  const turnos = useQuery({ queryKey: ['turnos-admin', `desde=${fecha}&hasta=${fecha}`], queryFn: () => pedir<TurnoAdminApi[]>(`/turnos?desde=${fecha}&hasta=${fecha}`) });

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="animate-entrar text-3xl font-bold">Inicio</h1>
        <div className="w-48">
          <Campo etiqueta="Fecha">
            <input type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value || hoy)} className={ENTRADA} />
          </Campo>
        </div>
      </div>

      {resumen.isError && <Aviso tipo="error">{mensajeDeError(resumen.error)}</Aviso>}
      {resumen.isPending && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-ds-lg" />)}
        </div>
      )}
      {resumen.data && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-prueba="cifras">
          <Cifra titulo="Total vendido" valor={formatearBs(resumen.data.totalCentavos)} destacado />
          <Cifra titulo="Efectivo" valor={formatearBs(resumen.data.efectivoCentavos)} />
          <Cifra titulo="QR" valor={formatearBs(resumen.data.qrCentavos)} />
          <Cifra titulo="N.º de ventas" valor={String(resumen.data.ventas)} />
        </div>
      )}

      <h2 className="text-xl font-semibold">Stock del día</h2>
      <TarjetasStock fecha={fecha} />

      {resumen.data && (
        <Link
          to="/admin/anulaciones"
          className={`flex min-h-14 items-center justify-between rounded-ds-lg border-2 px-4 text-lg font-semibold ${
            resumen.data.anulacionesPendientes > 0 ? 'border-peligro/40 bg-peligro-suave text-peligro' : 'border-borde bg-superficie'
          }`}
        >
          <span>Solicitudes de anulación pendientes</span>
          <span className="text-2xl">{resumen.data.anulacionesPendientes}</span>
        </Link>
      )}

      <h2 className="text-xl font-semibold">Turnos del día</h2>
      {turnos.isPending && <SkeletonTarjetas cantidad={2} alto="h-14" />}
      {turnos.data?.length === 0 && <p className="text-texto-suave">No hubo turnos este día.</p>}
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {turnos.data?.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-ds-lg border border-borde bg-superficie px-4 py-3">
            <span className="text-lg font-semibold">{t.cajeroNombre}</span>
            <span className="text-texto-suave">
              {formatearFechaHora(t.abiertoEn).slice(-5)} – {t.cerradoEn ? formatearFechaHora(t.cerradoEn).slice(-5) : 'abierto'}
            </span>
            <span className="ml-auto">{t.diferenciaCentavos === null ? <span className="text-texto-suave">Sin arqueo</span> : <Diferencia centavos={t.diferenciaCentavos} />}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

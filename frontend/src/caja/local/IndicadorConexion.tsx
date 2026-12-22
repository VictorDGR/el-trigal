import { useState } from 'react';
import { formatearBs, formatearFechaHora, MENSAJES_SYNC, textoCarro } from '@el-trigal/shared';
import { useSesion } from '../../sesion/SesionProvider';
import { Boton } from '../../ui/Boton';
import { cx } from '../../ui/cx';
import { IconoReloj, IconoSincronizar } from '../../ui/iconos';
import { Modal } from '../../ui/Modal';
import { Aviso } from '../../componentes/Aviso';
import { nombreCorto } from '../venta';
import { useCajaLocal } from './CajaLocal';
import type { ElementoCola } from './almacen';

/**
 * SPEC-015 §6: indicador de conexión siempre visible en la caja.
 * 🟢 En línea · 🔄 Sincronizando · N · 🟠 Sin conexión · N pendientes · 🔴 N rechazadas · revisar
 */
export function IndicadorConexion({ className }: { className?: string }) {
  const caja = useCajaLocal();
  const [abierto, setAbierto] = useState(false);

  let punto = 'bg-exito';
  let texto = 'En línea';
  if (caja.rechazadas > 0) [punto, texto] = ['bg-peligro', `${caja.rechazadas} ${caja.rechazadas === 1 ? 'rechazada' : 'rechazadas'} · revisar`];
  else if (caja.conexion === 'SIN_CONEXION') [punto, texto] = ['bg-aviso', `Sin conexión · ${caja.pendientes} ${caja.pendientes === 1 ? 'pendiente' : 'pendientes'}`];
  else if (caja.sincronizando || caja.pendientes > 0) [punto, texto] = ['bg-primario', `Sincronizando · ${caja.pendientes}`];
  else if (caja.necesitaSesion) [punto, texto] = ['bg-aviso', 'Vuelve a entrar para sincronizar'];

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        aria-label={`Conexión: ${texto}. Ver detalle`}
        className={cx(
          'inline-flex min-h-10 items-center gap-2 rounded-full border border-borde bg-superficie px-3 text-sm font-semibold whitespace-nowrap shadow-ds-sm transition-colors duration-150 hover:bg-superficie-hundida',
          caja.rechazadas > 0 && 'border-peligro/40 text-peligro',
          className,
        )}
        data-prueba="indicador-conexion"
      >
        {caja.sincronizando ? (
          <IconoSincronizar className="h-4 w-4 motion-safe:animate-spin" />
        ) : (
          <span className={cx('h-2.5 w-2.5 rounded-full', punto)} aria-hidden="true" />
        )}
        {texto}
      </button>
      <Modal abierto={abierto} onCerrar={() => setAbierto(false)} titulo="Conexión y sincronización">
        <PanelSincronizacion />
      </Modal>
    </>
  );
}

function PanelSincronizacion() {
  const caja = useCajaLocal();
  const { salir } = useSesion();
  const pendientes = caja.elementos.filter((e) => e.estado === 'PENDIENTE');
  const rechazadas = caja.elementos.filter((e) => e.estado === 'RECHAZADA');

  return (
    <div className="flex flex-col gap-4">
      {caja.conexion === 'SIN_CONEXION' ? (
        <Aviso tipo="aviso">Sin conexión con el servidor. Puedes seguir cobrando y registrando carros: se guardan en este dispositivo y se envían solos al volver la conexión.</Aviso>
      ) : (
        <Aviso tipo="exito">En línea con el servidor.</Aviso>
      )}
      {caja.necesitaSesion && (
        <Aviso tipo="aviso">
          Tu sesión venció. Vuelve a entrar con tu PIN para sincronizar; las ventas siguen guardadas en este dispositivo.{' '}
          <button type="button" onClick={() => salir()} className="font-semibold underline">
            Entrar de nuevo
          </button>
        </Aviso>
      )}
      {caja.ultimoError && <Aviso tipo="error">{caja.ultimoError}</Aviso>}

      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">Pendientes de sincronizar ({pendientes.length})</h3>
        {pendientes.length === 0 ? <p className="text-texto-suave">Nada pendiente.</p> : <ListaElementos elementos={pendientes} />}
      </section>

      {rechazadas.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-semibold text-peligro">Rechazadas ({rechazadas.length})</h3>
          <ListaElementos elementos={rechazadas} conQuitar />
        </section>
      )}

      {pendientes.length > 0 && <p className="text-sm text-texto-suave">No cierres sesión ni borres los datos del navegador hasta que se sincronicen.</p>}
      <Boton onClick={() => void caja.sincronizarAhora()} disabled={caja.sincronizando} icono={<IconoSincronizar />}>
        {caja.sincronizando ? 'Sincronizando…' : 'Sincronizar ahora'}
      </Boton>
    </div>
  );
}

function ListaElementos({ elementos, conQuitar = false }: { elementos: ElementoCola[]; conQuitar?: boolean }) {
  const caja = useCajaLocal();
  const nombres = new Map((caja.catalogo?.tipos ?? []).map((t) => [t.id, nombreCorto(t.nombre)]));
  return (
    <ul className="flex flex-col gap-2">
      {elementos.map((e) => (
        <li key={e.uuid} className={cx('flex flex-col gap-1 rounded-ds-md border px-3 py-2', e.estado === 'RECHAZADA' ? 'border-peligro/40 bg-peligro-suave' : 'border-borde bg-superficie-hundida')}>
          <span className="flex items-center gap-2 font-semibold">
            {e.estado === 'PENDIENTE' && <IconoReloj className="h-4 w-4 text-texto-suave" />}
            {e.tipo === 'VENTA' ? (
              <>
                Venta · {formatearBs(e.datos.totalCentavos)} · {e.datos.lineas.map((l) => `${nombres.get(l.tipoPanId) ?? 'Pan'} ${l.panesEntregados}`).join(' + ')}
              </>
            ) : (
              <>
                Carro (nro. al sincronizar) · {nombres.get(e.datos.tipoPanId) ?? 'Pan'} · {textoCarro(e.datos)}
              </>
            )}
            <span className="ml-auto text-sm font-normal text-texto-suave">{formatearFechaHora(e.tipo === 'VENTA' ? e.datos.creadaEnDispositivo : e.datos.creadoEnDispositivo).slice(-5)}</span>
          </span>
          {e.estado === 'RECHAZADA' && (
            <span className="text-sm font-semibold text-peligro">
              {e.motivo === MENSAJES_SYNC.turnoCerrado ? MENSAJES_SYNC.avisoRechazoTurno : `${e.motivo ?? 'Rechazada'}. Avisa al administrador`}
            </span>
          )}
          {conQuitar && !e.soloLocal && (
            <button type="button" onClick={() => void caja.quitarRechazada(e.uuid)} className="self-start text-sm font-semibold underline">
              Quitar de este dispositivo (el administrador ya la tiene en Sincronización)
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

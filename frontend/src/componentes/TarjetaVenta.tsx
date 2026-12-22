import type { ReactNode } from 'react';
import { detalleVenta, formatearBs, formatearFechaHora, type VentaApi } from '@el-trigal/shared';

/** Etiqueta del estado de una venta y de su última solicitud de anulación. */
export function EstadoVenta({ venta }: { venta: VentaApi }) {
  if (venta.estado === 'ANULADA') {
    return <span className="rounded-full bg-peligro-suave px-3 py-1 text-sm font-bold text-peligro">✕ ANULADA</span>;
  }
  if (venta.anulacion?.estado === 'PENDIENTE') {
    return <span className="rounded-full bg-aviso-suave px-3 py-1 text-sm font-bold text-aviso">! Anulación pendiente</span>;
  }
  if (venta.anulacion?.estado === 'RECHAZADA') {
    return <span className="rounded-full bg-superficie-hundida px-3 py-1 text-sm font-semibold text-texto-suave">Anulación rechazada</span>;
  }
  return null;
}

/** Tarjeta de una venta: n.º, hora, detalle ("Normal 100+15"), cliente, método, total y estado. */
export function TarjetaVenta({ venta: v, mostrarCajero = false, children }: { venta: VentaApi; mostrarCajero?: boolean; children?: ReactNode }) {
  const anulada = v.estado === 'ANULADA';
  return (
    <li className={`animate-aparecer flex flex-col gap-2 rounded-ds-lg border bg-superficie p-4 shadow-ds-sm ${anulada ? 'border-peligro/40' : 'border-borde'}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-lg font-bold">N.º {v.id}</span>
        <span className="text-base text-texto-suave">{formatearFechaHora(v.creadaEn).slice(-5)}</span>
        <EstadoVenta venta={v} />
        <span className={`ml-auto text-xl font-bold tabular-nums ${anulada ? 'text-texto-suave line-through' : ''}`}>{formatearBs(v.totalCentavos)}</span>
      </div>
      <div className="text-lg">{detalleVenta(v.lineas)}</div>
      <div className="text-sm text-texto-suave">
        {[mostrarCajero ? v.cajeroNombre : null, v.clienteNombre ?? 'Sin cliente', v.metodoPago === 'EFECTIVO' ? 'Efectivo' : 'QR'].filter(Boolean).join(' · ')}
      </div>
      {v.anulacion && v.anulacion.estado !== 'PENDIENTE' && (
        <div className="text-sm text-texto-suave">
          Motivo: “{v.anulacion.motivo}”{v.anulacion.comentarioAdmin ? ` · Admin: “${v.anulacion.comentarioAdmin}”` : ''}
        </div>
      )}
      {children}
    </li>
  );
}

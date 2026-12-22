import type { LineaVenta, Prisma, SolicitudAnulacion, Venta } from '@prisma/client';
import type { LineaCalculadaApi, VentaApi } from '@el-trigal/shared';

type Tx = Prisma.TransactionClient;

/** include de Prisma para armar una VentaApi completa. */
export const INCLUIR_VENTA = {
  lineas: true,
  cajero: { select: { nombre: true } },
  cliente: { select: { nombre: true } },
  solicitudesAnulacion: { orderBy: { creadaEn: 'desc' }, take: 1 },
} as const satisfies Prisma.VentaInclude;

export type VentaCompleta = Venta & {
  lineas: LineaVenta[];
  cajero: { nombre: string };
  cliente: { nombre: string } | null;
  solicitudesAnulacion: SolicitudAnulacion[];
};

export async function nombresDeTipos(tx: Tx): Promise<Map<number, string>> {
  const tipos = await tx.tipoPan.findMany({ select: { id: true, nombre: true } });
  return new Map(tipos.map((t) => [t.id, t.nombre]));
}

export function aVentaApi(v: VentaCompleta, nombres: Map<number, string>): VentaApi {
  const lineas = [...v.lineas]
    .sort((a, b) => a.id - b.id)
    .map<LineaCalculadaApi>((l) => ({
      tipoPanId: l.tipoPanId,
      tipoPanNombre: nombres.get(l.tipoPanId) ?? '',
      modo: l.modo,
      valorIngresado: l.valorIngresado,
      precioCentavosSnapshot: l.precioCentavosSnapshot,
      vendajePorcentajeSnapshot: l.vendajePorcentajeSnapshot,
      umbralVendajeSnapshot: l.umbralVendajeSnapshot,
      panesPagados: l.panesPagados,
      panesVendaje: l.panesVendaje,
      panesEntregados: l.panesEntregados,
      montoCentavos: l.montoCentavos,
    }));
  const s = v.solicitudesAnulacion[0];
  return {
    id: v.id,
    turnoId: v.turnoId,
    cajeroId: v.cajeroId,
    cajeroNombre: v.cajero.nombre,
    clienteId: v.clienteId,
    clienteNombre: v.cliente?.nombre ?? null,
    reservaId: v.reservaId ?? null,
    fechaNegocio: v.fechaNegocio.toISOString().slice(0, 10),
    creadaEn: v.creadaEn.toISOString(),
    metodoPago: v.metodoPago,
    estadoPago: v.estadoPago,
    estado: v.estado,
    lineas,
    totalCentavos: v.totalCentavos,
    totalPanesEntregados: lineas.reduce((t, l) => t + l.panesEntregados, 0),
    anulacion: s ? { id: s.id, estado: s.estado, motivo: s.motivo, comentarioAdmin: s.comentarioAdmin } : null,
  };
}

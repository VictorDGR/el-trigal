import { ESTADOS_ACTIVOS } from '@el-trigal/shared';
import type { Prisma } from '@prisma/client';

type Lector = Pick<Prisma.TransactionClient, 'reserva'>;

export const aFechaBd = (fecha: string) => new Date(`${fecha}T00:00:00.000Z`);
export const deFechaBd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Panes entregados (con yapa) de las reservas ACTIVAS de un día, por tipo (SPEC-011 §5).
 * `excluir`: no cuenta esa reserva (al confirmarla ya estaba dentro de las activas).
 */
export async function activasPorTipo(db: Lector, fecha: string, excluir?: number): Promise<Map<number, number>> {
  const reservas = await db.reserva.findMany({
    where: { fechaRetiro: aFechaBd(fecha), estado: { in: ESTADOS_ACTIVOS } },
    select: { id: true, lineas: { select: { tipoPanId: true, panesEntregados: true } } },
  });
  const suma = new Map<number, number>();
  for (const r of reservas) {
    if (r.id === excluir) continue;
    for (const l of r.lineas) suma.set(l.tipoPanId, (suma.get(l.tipoPanId) ?? 0) + l.panesEntregados);
  }
  return suma;
}

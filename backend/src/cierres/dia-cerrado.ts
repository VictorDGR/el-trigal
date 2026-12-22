import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/** SPEC-014 §3 (C4): con el día cerrado no se crean ventas, carros ni turnos de esa fecha. Cerrar un turno sí se puede. */
export async function exigirDiaAbierto(db: Pick<Prisma.TransactionClient, 'cierreDia'>, fecha: string): Promise<void> {
  const cerrado = await db.cierreDia.findFirst({ where: { fecha: new Date(`${fecha}T00:00:00.000Z`), estado: 'VIGENTE' }, select: { id: true } });
  if (cerrado) {
    const [a, m, d] = fecha.split('-');
    throw new ConflictException(`El día ${d}/${m}/${a} está cerrado. Pide al admin que lo reabra`);
  }
}

/** SPEC-015 §8: ¿hay un cierre VIGENTE para esa fecha? (la sincronización acepta igual y marca). */
export async function diaCerrado(db: Pick<Prisma.TransactionClient, 'cierreDia'>, fecha: string): Promise<boolean> {
  return (await db.cierreDia.findFirst({ where: { fecha: new Date(`${fecha}T00:00:00.000Z`), estado: 'VIGENTE' }, select: { id: true } })) !== null;
}

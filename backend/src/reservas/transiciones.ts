import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { fechaNegocio, type EstadoReserva } from '@el-trigal/shared';
import { deFechaBd } from './activas';

/**
 * Piezas de reservas que corren DENTRO de otras transacciones (venta de SPEC-004, anulación de SPEC-006).
 * Son funciones (no un servicio) para no crear dependencias circulares entre módulos.
 */
type Tx = Prisma.TransactionClient;

/** Espacio del candado por día de retiro (en uso: 3 turnos, 4 carros, 5 anulaciones, 6 perfiles). */
export const CANDADO_RESERVAS = 7;

export async function bloquearDiaReservas(tx: Tx, fecha: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CANDADO_RESERVAS}::int, ${Number(fecha.replace(/-/g, ''))}::int)`;
}

/** SPEC-012 R8: todo cambio de estado queda registrado. usuarioId null = tarea automática. */
export async function registrarHistorial(
  tx: Tx,
  reservaId: number,
  anterior: EstadoReserva | null,
  nuevo: EstadoReserva,
  usuarioId: number | null,
  motivo?: string | null,
): Promise<void> {
  await tx.historialReserva.create({ data: { reservaId, estadoAnterior: anterior, estadoNuevo: nuevo, usuarioId, motivo: motivo ?? null } });
}

export const MENSAJES_ENTREGA = {
  noEncontrada: 'Reserva no encontrada',
  noConfirmada: 'La reserva no está confirmada',
  noEsDeHoy: 'La reserva no es de hoy',
} as const;

/**
 * Antes de crear la venta: la reserva debe estar CONFIRMADA en la base y ser de hoy.
 * R6: se entrega aunque haya pasado el límite, mientras la tarea no la haya marcado VENCIDA.
 * Toma el candado del día y devuelve el cliente de la reserva.
 */
export async function prepararEntrega(tx: Tx, reservaId: number, ahora: Date): Promise<{ clienteId: number }> {
  const previa = await tx.reserva.findUnique({ where: { id: reservaId }, select: { fechaRetiro: true } });
  if (!previa) throw new NotFoundException(MENSAJES_ENTREGA.noEncontrada);
  const fecha = deFechaBd(previa.fechaRetiro);
  await bloquearDiaReservas(tx, fecha);
  const r = await tx.reserva.findUnique({
    where: { id: reservaId },
    select: { estado: true, clienteId: true, ventaId: true, cerradaPor: { select: { nombre: true } } },
  });
  if (!r) throw new NotFoundException(MENSAJES_ENTREGA.noEncontrada);
  if (r.estado === 'ENTREGADA') throw new ConflictException(`Esta reserva ya fue atendida por ${r.cerradaPor?.nombre ?? 'otra persona'}`);
  if (r.estado !== 'CONFIRMADA') throw new ConflictException(MENSAJES_ENTREGA.noConfirmada);
  if (fecha !== fechaNegocio(ahora)) throw new ConflictException(MENSAJES_ENTREGA.noEsDeHoy);
  return { clienteId: r.clienteId };
}

/** Después de crear la venta (misma transacción): la reserva queda ENTREGADA con su venta vigente. */
export async function marcarEntregada(tx: Tx, reservaId: number, ventaId: number, cajeroId: number, ahora: Date): Promise<void> {
  await tx.reserva.update({ where: { id: reservaId }, data: { estado: 'ENTREGADA', ventaId, cerradaEn: ahora, cerradaPorId: cajeroId } });
  await registrarHistorial(tx, reservaId, 'CONFIRMADA', 'ENTREGADA', cajeroId);
}

/**
 * Al anular una venta (SPEC-006): si entregaba una reserva, la reserva suelta el vínculo (R2: la venta no se toca)
 * y vuelve a CONFIRMADA si es de hoy y no pasó el límite; si no, queda CANCELADA con "Venta anulada".
 */
export async function alAnularVenta(tx: Tx, ventaId: number, personaId: number, ahora: Date): Promise<void> {
  const r = await tx.reserva.findUnique({ where: { ventaId }, select: { id: true, estado: true, fechaRetiro: true, limiteEn: true } });
  if (!r) return;
  await bloquearDiaReservas(tx, deFechaBd(r.fechaRetiro));
  const vuelve = deFechaBd(r.fechaRetiro) === fechaNegocio(ahora) && r.limiteEn.getTime() >= ahora.getTime();
  const nuevo: EstadoReserva = vuelve ? 'CONFIRMADA' : 'CANCELADA';
  await tx.reserva.update({
    where: { id: r.id },
    data: vuelve ? { estado: nuevo, ventaId: null, cerradaEn: null, cerradaPorId: null } : { estado: nuevo, ventaId: null, cerradaEn: ahora, cerradaPorId: personaId, motivo: 'Venta anulada' },
  });
  await registrarHistorial(tx, r.id, r.estado, nuevo, personaId, 'Venta anulada');
}

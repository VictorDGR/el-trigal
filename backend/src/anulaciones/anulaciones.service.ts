import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, SolicitudAnulacion } from '@prisma/client';
import type { EstadoSolicitud, SolicitudAnulacionApi } from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Reloj } from '../comun/reloj';
import { aVentaApi, INCLUIR_VENTA, nombresDeTipos } from '../ventas/venta-api';
import { alAnularVenta } from '../reservas/transiciones';
import { eventoAuditoria } from '../outbox/eventos';
import { formatearBs } from '@el-trigal/shared';

export const MENSAJES_ANULACION = {
  ventaNoEncontrada: 'Venta no encontrada',
  solicitudNoEncontrada: 'Solicitud no encontrada',
  yaAnulada: 'La venta ya está anulada',
  yaPendiente: 'Ya hay una solicitud pendiente para esta venta',
  yaResuelta: 'La solicitud ya fue resuelta',
} as const;

/** Espacio del candado de PostgreSQL por venta (evita dos resoluciones a la vez). */
const CANDADO_VENTA = 5;

type Tx = Prisma.TransactionClient;

const INCLUIR_SOLICITUD = {
  solicitadaPor: { select: { nombre: true } },
  resueltaPor: { select: { nombre: true } },
  venta: { include: INCLUIR_VENTA },
} as const satisfies Prisma.SolicitudAnulacionInclude;

@Injectable()
export class AnulacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reloj: Reloj,
  ) {}

  /** El cajero solo puede pedir anular SUS ventas válidas, y una sola solicitud pendiente por venta. */
  async solicitar(cajeroId: number, ventaId: number, motivo: string): Promise<SolicitudAnulacionApi> {
    const id = await this.prisma.$transaction(async (tx) => {
      const venta = await this.bloquearVenta(tx, ventaId);
      if (venta.cajeroId !== cajeroId) throw new NotFoundException(MENSAJES_ANULACION.ventaNoEncontrada);
      if (venta.estado === 'ANULADA') throw new ConflictException(MENSAJES_ANULACION.yaAnulada);
      if (await this.pendienteDe(tx, ventaId)) throw new ConflictException(MENSAJES_ANULACION.yaPendiente);
      const s = await tx.solicitudAnulacion.create({
        data: { ventaId, solicitadaPorId: cajeroId, motivo, creadaEn: this.reloj.ahora() },
      });
      return s.id;
    });
    return this.obtener(id);
  }

  async listar(estado?: EstadoSolicitud): Promise<SolicitudAnulacionApi[]> {
    const solicitudes = await this.prisma.solicitudAnulacion.findMany({
      where: estado ? { estado } : undefined,
      include: INCLUIR_SOLICITUD,
      orderBy: [{ creadaEn: 'desc' }, { id: 'desc' }],
    });
    const nombres = await nombresDeTipos(this.prisma);
    return solicitudes.map((s) => this.aApi(s, nombres));
  }

  async aprobar(adminId: number, solicitudId: number, comentario?: string): Promise<SolicitudAnulacionApi> {
    return this.resolver(adminId, solicitudId, 'APROBADA', comentario);
  }

  async rechazar(adminId: number, solicitudId: number, comentario?: string): Promise<SolicitudAnulacionApi> {
    return this.resolver(adminId, solicitudId, 'RECHAZADA', comentario);
  }

  /**
   * Anulación directa del admin: queda como solicitud APROBADA por él mismo.
   * Si había una PENDIENTE de esa venta, se aprueba esa (queda el cajero que la pidió).
   */
  async anularDirecto(adminId: number, ventaId: number, motivo: string): Promise<SolicitudAnulacionApi> {
    const id = await this.prisma.$transaction(async (tx) => {
      const venta = await this.bloquearVenta(tx, ventaId);
      if (venta.estado === 'ANULADA') throw new ConflictException(MENSAJES_ANULACION.yaAnulada);
      const ahora = this.reloj.ahora();
      const pendiente = await this.pendienteDe(tx, ventaId);
      const s = pendiente
        ? await tx.solicitudAnulacion.update({
            where: { id: pendiente.id },
            data: { estado: 'APROBADA', resueltaPorId: adminId, resueltaEn: ahora, comentarioAdmin: motivo },
          })
        : await tx.solicitudAnulacion.create({
            data: {
              ventaId,
              solicitadaPorId: adminId,
              motivo,
              estado: 'APROBADA',
              resueltaPorId: adminId,
              resueltaEn: ahora,
              creadaEn: ahora,
            },
          });
      await tx.venta.update({ where: { id: ventaId }, data: { estado: 'ANULADA' } });
      await alAnularVenta(tx, ventaId, adminId, this.reloj.ahora()); // SPEC-012: la reserva suelta la venta (R2)
      await this.auditarAnulacion(tx, ventaId, pendiente ? pendiente.solicitadaPorId : null, adminId);
      return s.id;
    });
    return this.obtener(id);
  }

  private async resolver(
    adminId: number,
    solicitudId: number,
    estado: 'APROBADA' | 'RECHAZADA',
    comentario?: string,
  ): Promise<SolicitudAnulacionApi> {
    await this.prisma.$transaction(async (tx) => {
      const previa = await this.exigirSolicitud(tx, solicitudId);
      await this.bloquearVenta(tx, previa.ventaId);
      const s = await this.exigirSolicitud(tx, solicitudId); // releída con el candado tomado
      if (s.estado !== 'PENDIENTE') throw new ConflictException(MENSAJES_ANULACION.yaResuelta);
      await tx.solicitudAnulacion.update({
        where: { id: s.id },
        data: { estado, resueltaPorId: adminId, resueltaEn: this.reloj.ahora(), comentarioAdmin: comentario ?? null },
      });
      // Al aprobar, la venta queda ANULADA: deja de contar en totales, efectivo/QR y stock. Nunca se borra.
      if (estado === 'APROBADA') {
        await tx.venta.update({ where: { id: s.ventaId }, data: { estado: 'ANULADA' } });
        await alAnularVenta(tx, s.ventaId, adminId, this.reloj.ahora()); // SPEC-012: la reserva suelta la venta (R2)
        await this.auditarAnulacion(tx, s.ventaId, s.solicitadaPorId, adminId);
      }
    });
    return this.obtener(solicitudId);
  }

  /** SPEC-013: ANULACION_APROBADA, sin el motivo (texto libre, M2). */
  private async auditarAnulacion(tx: Tx, ventaId: number, solicitadaPorId: number | null, adminId: number): Promise<void> {
    const venta = await tx.venta.findUnique({ where: { id: ventaId }, select: { totalCentavos: true } });
    const cajero = solicitadaPorId ? await tx.usuario.findUnique({ where: { id: solicitadaPorId }, select: { nombre: true, rol: true } }) : null;
    await eventoAuditoria(
      tx,
      'ANULACION_APROBADA',
      { usuarioId: adminId },
      { venta: ventaId, montoBs: formatearBs(venta?.totalCentavos ?? 0), pidio: cajero && cajero.rol === 'CAJERO' ? cajero.nombre : 'Anulación directa del admin' },
      this.reloj.ahora(),
    );
  }

  private async bloquearVenta(tx: Tx, ventaId: number) {
    if (!Number.isInteger(ventaId) || ventaId <= 0) throw new NotFoundException(MENSAJES_ANULACION.ventaNoEncontrada);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CANDADO_VENTA}::int, ${ventaId}::int)`;
    const venta = await tx.venta.findUnique({ where: { id: ventaId } });
    if (!venta) throw new NotFoundException(MENSAJES_ANULACION.ventaNoEncontrada);
    return venta;
  }

  private pendienteDe(tx: Tx, ventaId: number) {
    return tx.solicitudAnulacion.findFirst({ where: { ventaId, estado: 'PENDIENTE' } });
  }

  private async exigirSolicitud(tx: Tx, id: number): Promise<SolicitudAnulacion> {
    const s = Number.isInteger(id) && id > 0 ? await tx.solicitudAnulacion.findUnique({ where: { id } }) : null;
    if (!s) throw new NotFoundException(MENSAJES_ANULACION.solicitudNoEncontrada);
    return s;
  }

  private async obtener(id: number): Promise<SolicitudAnulacionApi> {
    const s = await this.prisma.solicitudAnulacion.findUnique({ where: { id }, include: INCLUIR_SOLICITUD });
    if (!s) throw new NotFoundException(MENSAJES_ANULACION.solicitudNoEncontrada);
    return this.aApi(s, await nombresDeTipos(this.prisma));
  }

  private aApi(
    s: Prisma.SolicitudAnulacionGetPayload<{ include: typeof INCLUIR_SOLICITUD }>,
    nombres: Map<number, string>,
  ): SolicitudAnulacionApi {
    return {
      id: s.id,
      estado: s.estado,
      motivo: s.motivo,
      comentarioAdmin: s.comentarioAdmin,
      solicitadaPorNombre: s.solicitadaPor.nombre,
      creadaEn: s.creadaEn.toISOString(),
      resueltaPorNombre: s.resueltaPor?.nombre ?? null,
      resueltaEn: s.resueltaEn ? s.resueltaEn.toISOString() : null,
      venta: aVentaApi(s.venta, nombres),
    };
  }
}

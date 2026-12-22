import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  EstadoVinculo,
  MiPerfilApi,
  PerfilClienteApi,
  PerfilClienteEntrada,
  SolicitarVinculoEntrada,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { bloquearPerfil } from './candado-perfil';
import { aliasCliente, eventoAuditoria } from '../outbox/eventos';

export const MENSAJES_PORTAL = {
  perfilIncompleto: 'Primero completa tu perfil',
  yaVinculada: 'Tu cuenta ya está vinculada',
  solicitudPendiente: 'Ya tienes una solicitud pendiente',
  cuentaNoEncontrada: 'Cuenta no encontrada',
} as const;

interface PerfilConSolicitud {
  clienteId: number | null;
  solicitudes: { estado: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA'; comentarioAdmin: string | null }[];
}

/** Estado del vínculo según el perfil y su última solicitud (SPEC-009 §4.3). */
export function estadoVinculo(perfil: PerfilConSolicitud | null): { estado: EstadoVinculo; comentarioAdmin?: string | null } {
  if (perfil?.clienteId) return { estado: 'VINCULADO' };
  const ultima = perfil?.solicitudes[0];
  if (ultima?.estado === 'PENDIENTE') return { estado: 'PENDIENTE' };
  if (ultima?.estado === 'RECHAZADA') return { estado: 'RECHAZADA', comentarioAdmin: ultima.comentarioAdmin };
  return { estado: 'SIN_CLIENTE' };
}

export const INCLUIR_ULTIMA_SOLICITUD = {
  solicitudes: { select: { estado: true, comentarioAdmin: true }, orderBy: { id: 'desc' }, take: 1 },
} as const;

/** Portal del cliente: perfil y vínculo con un Cliente (SPEC-009). Solo rol CLIENTE. */
@Injectable()
export class PortalService {
  constructor(private readonly prisma: PrismaService) {}

  async miPerfil(usuarioId: number): Promise<MiPerfilApi> {
    const usuario = await this.prisma.usuario.findUnique({ where: { id: usuarioId }, select: { nombre: true, correo: true } });
    if (!usuario) throw new NotFoundException(MENSAJES_PORTAL.cuentaNoEncontrada);
    const perfil = await this.prisma.perfilCliente.findUnique({ where: { usuarioId }, include: INCLUIR_ULTIMA_SOLICITUD });
    return {
      correo: usuario.correo,
      nombreGoogle: usuario.nombre,
      perfil: perfil ? aPerfilApi(perfil) : null,
      vinculo: estadoVinculo(perfil),
    };
  }

  /** PUT /api/portal/perfil: crea o actualiza; también actualiza Usuario.nombre. */
  async guardarPerfil(usuarioId: number, d: PerfilClienteEntrada): Promise<PerfilClienteApi> {
    return this.prisma.$transaction(async (tx) => {
      const existente = await tx.perfilCliente.findUnique({ where: { usuarioId }, select: { id: true } });
      const datos = { nombre: d.nombre, celular: d.celular, nombreTienda: d.nombreTienda };
      const perfil = existente
        ? await tx.perfilCliente.update({ where: { id: existente.id }, data: datos })
        : await tx.perfilCliente.create({ data: { ...datos, usuarioId } });
      await tx.usuario.update({ where: { id: usuarioId }, data: { nombre: d.nombre } });
      return aPerfilApi(perfil);
    });
  }

  /**
   * POST /api/portal/vinculo.
   * "Soy nuevo": crea su Cliente y lo vincula (P1, sin aprobación).
   * "Ya compro": crea una solicitud que resuelve el admin.
   */
  async solicitarVinculo(usuarioId: number, d: SolicitarVinculoEntrada): Promise<MiPerfilApi['vinculo']> {
    const inicial = await this.prisma.perfilCliente.findUnique({ where: { usuarioId }, select: { id: true } });
    if (!inicial) throw new ConflictException(MENSAJES_PORTAL.perfilIncompleto);

    return this.prisma.$transaction(async (tx) => {
      await bloquearPerfil(tx, inicial.id);
      const perfil = await tx.perfilCliente.findUnique({ where: { id: inicial.id }, include: INCLUIR_ULTIMA_SOLICITUD });
      if (!perfil) throw new ConflictException(MENSAJES_PORTAL.perfilIncompleto);
      const actual = estadoVinculo(perfil);
      if (actual.estado === 'VINCULADO') throw new ConflictException(MENSAJES_PORTAL.yaVinculada);
      if (actual.estado === 'PENDIENTE') throw new ConflictException(MENSAJES_PORTAL.solicitudPendiente);

      if (!d.yaCompro) {
        const cliente = await tx.cliente.create({
          data: { nombre: perfil.nombre, celular: perfil.celular, creadoPorId: usuarioId },
          select: { id: true },
        });
        await tx.perfilCliente.update({ where: { id: perfil.id }, data: { clienteId: cliente.id } });
        // SPEC-013 (M10): "Soy nuevo" también cuenta como cliente vinculado
        await eventoAuditoria(tx, 'CLIENTE_VINCULADO', { texto: 'Portal del cliente' }, { cliente: aliasCliente(cliente.id), como: 'CLIENTE_NUEVO' }, new Date());
        return { estado: 'VINCULADO' as const };
      }
      await tx.solicitudVinculo.create({ data: { perfilId: perfil.id, nota: d.nota ?? null } });
      return { estado: 'PENDIENTE' as const };
    });
  }
}

function aPerfilApi(p: { nombre: string; celular: string; nombreTienda: string }): PerfilClienteApi {
  return { nombre: p.nombre, celular: p.celular, nombreTienda: p.nombreTienda };
}

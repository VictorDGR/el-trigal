import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  normalizarCelular,
  type CoincidenciaClienteApi,
  type CuentaPortalApi,
  type SolicitudVinculoApi,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Reloj } from '../comun/reloj';
import { bloquearPerfil, esUnicoRepetido } from '../portal/candado-perfil';
import { estadoVinculo, INCLUIR_ULTIMA_SOLICITUD } from '../portal/portal.service';
import { aliasCliente, eventoAuditoria } from '../outbox/eventos';

export const MENSAJES_VINCULO = {
  noEncontrada: 'Solicitud no encontrada',
  yaResuelta: 'La solicitud ya fue resuelta',
  clienteNoEncontrado: 'Cliente no encontrado',
  clienteOcupado: 'Ese cliente ya está vinculado a otra cuenta',
  cuentaNoEncontrada: 'Cuenta no encontrada',
} as const;

const ESTADOS = ['PENDIENTE', 'APROBADA', 'RECHAZADA'] as const;
type EstadoSolicitud = (typeof ESTADOS)[number];
const MAX_COINCIDENCIAS = 5;

/** Admin: solicitudes de vínculo y cuentas del portal (SPEC-009 §4.3). */
@Injectable()
export class VinculosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reloj: Reloj,
  ) {}

  async listar(estado: unknown): Promise<SolicitudVinculoApi[]> {
    const filtro: EstadoSolicitud = ESTADOS.includes(estado as EstadoSolicitud) ? (estado as EstadoSolicitud) : 'PENDIENTE';
    const solicitudes = await this.prisma.solicitudVinculo.findMany({
      where: { estado: filtro },
      include: { perfil: { include: { usuario: { select: { correo: true } } } } },
      orderBy: filtro === 'PENDIENTE' ? { creadaEn: 'asc' } : { resueltaEn: 'desc' },
      take: 200,
    });
    const lista: SolicitudVinculoApi[] = [];
    for (const s of solicitudes) {
      lista.push({
        id: s.id,
        creadaEn: s.creadaEn.toISOString(),
        nota: s.nota,
        estado: s.estado,
        perfil: {
          nombre: s.perfil.nombre,
          celular: s.perfil.celular,
          nombreTienda: s.perfil.nombreTienda,
          correo: s.perfil.usuario.correo,
        },
        coincidencias: filtro === 'PENDIENTE' ? await this.coincidencias(s.perfil.nombre, s.perfil.celular) : [],
      });
    }
    return lista;
  }

  /** Clientes parecidos, sin cuenta del portal: primero el mismo celular, luego el nombre. */
  private async coincidencias(nombre: string, celular: string): Promise<CoincidenciaClienteApi[]> {
    const palabras = nombre.split(/\s+/).filter((p) => p.length >= 3);
    const candidatos = await this.prisma.cliente.findMany({
      where: {
        OR: [
          { celular: { contains: celular.slice(-4) } },
          ...palabras.map((p) => ({ nombre: { contains: p, mode: 'insensitive' as const } })),
        ],
      },
      select: { id: true, nombre: true, celular: true },
      orderBy: { nombre: 'asc' },
      take: 50,
    });
    if (candidatos.length === 0) return [];
    const conCuenta = await this.prisma.perfilCliente.findMany({
      where: { clienteId: { in: candidatos.map((c) => c.id) } },
      select: { clienteId: true },
    });
    const ocupados = new Set(conCuenta.map((p) => p.clienteId));
    const puntaje = (c: { nombre: string; celular: string | null }) =>
      (c.celular && normalizarCelular(c.celular) === celular ? 100 : 0) +
      palabras.filter((p) => c.nombre.toLowerCase().includes(p.toLowerCase())).length;
    return candidatos
      .filter((c) => !ocupados.has(c.id) && puntaje(c) > 0)
      .sort((a, b) => puntaje(b) - puntaje(a))
      .slice(0, MAX_COINCIDENCIAS);
  }

  async aprobar(id: number, clienteId: number, adminId: number): Promise<{ ok: true }> {
    const perfilId = await this.perfilDeSolicitud(id);
    try {
      await this.prisma.$transaction(async (tx) => {
        await bloquearPerfil(tx, perfilId);
        const s = await tx.solicitudVinculo.findUnique({ where: { id } });
        if (!s) throw new NotFoundException(MENSAJES_VINCULO.noEncontrada);
        if (s.estado !== 'PENDIENTE') throw new ConflictException(MENSAJES_VINCULO.yaResuelta);
        const cliente = await tx.cliente.findUnique({ where: { id: clienteId }, select: { id: true } });
        if (!cliente) throw new NotFoundException(MENSAJES_VINCULO.clienteNoEncontrado);
        const ocupado = await tx.perfilCliente.findFirst({ where: { clienteId }, select: { id: true } });
        if (ocupado) throw new ConflictException(MENSAJES_VINCULO.clienteOcupado);
        await tx.solicitudVinculo.update({
          where: { id },
          data: { estado: 'APROBADA', clienteId, resueltaPorId: adminId, resueltaEn: this.reloj.ahora() },
        });
        await tx.perfilCliente.update({ where: { id: perfilId }, data: { clienteId } });
        // SPEC-013 (M10): solo "Cliente #ID", nunca el nombre (E6)
        await eventoAuditoria(tx, 'CLIENTE_VINCULADO', { usuarioId: adminId }, { cliente: aliasCliente(clienteId), como: 'APROBADO_POR_ADMIN' }, this.reloj.ahora());
      });
    } catch (e) {
      // Dos admins a la vez con el mismo Cliente: lo frena el @unique de PerfilCliente.clienteId.
      if (esUnicoRepetido(e)) throw new ConflictException(MENSAJES_VINCULO.clienteOcupado);
      throw e;
    }
    return { ok: true };
  }

  async rechazar(id: number, comentario: string, adminId: number): Promise<{ ok: true }> {
    const perfilId = await this.perfilDeSolicitud(id);
    await this.prisma.$transaction(async (tx) => {
      await bloquearPerfil(tx, perfilId);
      const s = await tx.solicitudVinculo.findUnique({ where: { id } });
      if (!s) throw new NotFoundException(MENSAJES_VINCULO.noEncontrada);
      if (s.estado !== 'PENDIENTE') throw new ConflictException(MENSAJES_VINCULO.yaResuelta);
      await tx.solicitudVinculo.update({
        where: { id },
        data: { estado: 'RECHAZADA', comentarioAdmin: comentario, resueltaPorId: adminId, resueltaEn: this.reloj.ahora() },
      });
    });
    return { ok: true };
  }

  async cuentas(buscar: unknown): Promise<CuentaPortalApi[]> {
    const q = typeof buscar === 'string' ? buscar.trim().slice(0, 50) : '';
    const usuarios = await this.prisma.usuario.findMany({
      where: {
        rol: 'CLIENTE',
        ...(q ? { OR: [{ nombre: { contains: q, mode: 'insensitive' as const } }, { correo: { contains: q, mode: 'insensitive' as const } }] } : {}),
      },
      select: { id: true, nombre: true, correo: true, activo: true },
      orderBy: { creadoEn: 'desc' },
      take: 200,
    });
    if (usuarios.length === 0) return [];
    const perfiles = await this.prisma.perfilCliente.findMany({
      where: { usuarioId: { in: usuarios.map((u) => u.id) } },
      include: INCLUIR_ULTIMA_SOLICITUD,
    });
    const porUsuario = new Map(perfiles.map((p) => [p.usuarioId, p]));
    return usuarios.map((u) => {
      const p = porUsuario.get(u.id) ?? null;
      return {
        usuarioId: u.id,
        nombre: u.nombre,
        correo: u.correo,
        nombreTienda: p?.nombreTienda ?? null,
        activo: u.activo,
        vinculo: estadoVinculo(p).estado,
        clienteId: p?.clienteId ?? null,
      };
    });
  }

  async cambiarCuenta(usuarioId: number, activo: boolean): Promise<{ ok: true }> {
    const u = Number.isInteger(usuarioId) && usuarioId > 0 ? await this.prisma.usuario.findUnique({ where: { id: usuarioId }, select: { rol: true } }) : null;
    if (!u || u.rol !== 'CLIENTE') throw new NotFoundException(MENSAJES_VINCULO.cuentaNoEncontrada);
    await this.prisma.usuario.update({ where: { id: usuarioId }, data: { activo } });
    return { ok: true };
  }

  private async perfilDeSolicitud(id: number): Promise<number> {
    const s = Number.isInteger(id) && id > 0 ? await this.prisma.solicitudVinculo.findUnique({ where: { id }, select: { perfilId: true } }) : null;
    if (!s) throw new NotFoundException(MENSAJES_VINCULO.noEncontrada);
    return s.perfilId;
  }
}

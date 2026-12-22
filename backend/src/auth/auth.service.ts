import { ConflictException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import type {
  CajeroLogin,
  CambioPasswordAdminEntrada,
  LoginAdminEntrada,
  LoginPinEntrada,
  RespuestaLogin,
  Rol,
  UsuarioSesion,
  UsuarioYo,
  ViaSesion,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Reloj } from '../comun/reloj';
import { MENSAJES } from './mensajes';

export const MAX_INTENTOS = 5;
export const MINUTOS_BLOQUEO = 5;
/** Duración del token en segundos: 8 h admin, 12 h cajero, 30 días cliente (SPEC-009 §4.2). */
const DURACION_TOKEN_SEGUNDOS: Record<Rol, number> = { ADMIN: 8 * 3600, CAJERO: 12 * 3600, CLIENTE: 30 * 24 * 3600 };

export interface ContenidoToken {
  sub: number;
  rol: Rol;
  /** Cómo se abrió la sesión. Los tokens anteriores a SPEC-009 no lo traen. */
  via?: ViaSesion;
  /** Solo lo tienen los tokens que no son de sesión (p. ej. el estado de OAuth): el guard los rechaza. */
  aud?: string;
}

interface UsuarioCredenciales {
  id: number;
  nombre: string;
  rol: Rol;
  activo: boolean;
  intentosFallidos: number;
  bloqueadoHasta: Date | null;
}

export class BloqueadoException extends HttpException {
  constructor() {
    super(MENSAJES.bloqueado, HttpStatus.LOCKED);
  }
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly reloj: Reloj,
  ) {}

  async loginAdmin({ usuario, password }: LoginAdminEntrada): Promise<RespuestaLogin> {
    const u = await this.prisma.usuario.findUnique({ where: { usuario } });
    if (!u || u.rol !== 'ADMIN' || !u.passwordHash) {
      throw new UnauthorizedException(MENSAJES.credencialesAdmin);
    }
    await this.verificarClave(u, u.passwordHash, password, MENSAJES.credencialesAdmin);
    return this.emitirSesion(u, 'password');
  }

  async loginPin({ cajeroId, pin }: LoginPinEntrada): Promise<RespuestaLogin> {
    const u = await this.prisma.usuario.findUnique({ where: { id: cajeroId } });
    if (!u || u.rol !== 'CAJERO' || !u.pinHash) {
      throw new UnauthorizedException(MENSAJES.pinIncorrecto);
    }
    await this.verificarClave(u, u.pinHash, pin, MENSAJES.pinIncorrecto);
    return this.emitirSesion(u, 'pin');
  }

  async cambiarPasswordAdmin(usuarioId: number, datos: CambioPasswordAdminEntrada): Promise<{ ok: true }> {
    const u = await this.prisma.usuario.findUnique({ where: { id: usuarioId } });
    if (!u || u.rol !== 'ADMIN' || !u.passwordHash) {
      throw new UnauthorizedException(MENSAJES.passwordActualIncorrecta);
    }
    // La contraseña actual incorrecta cuenta para el bloqueo (SPEC-002).
    await this.verificarClave(u, u.passwordHash, datos.passwordActual, MENSAJES.passwordActualIncorrecta);
    await this.prisma.usuario.update({
      where: { id: u.id },
      data: { passwordHash: await argon2.hash(datos.passwordNueva) },
    });
    return { ok: true };
  }

  /** GET /api/auth/yo: agrega datos según el rol (SPEC-009 §4.3). */
  async yo(usuario: UsuarioSesion): Promise<UsuarioYo> {
    if (usuario.rol === 'ADMIN') {
      const u = await this.prisma.usuario.findUnique({ where: { id: usuario.id }, select: { correo: true, googleSub: true } });
      return { ...usuario, googleVinculado: u?.googleSub ? (u.correo ?? null) : null };
    }
    if (usuario.rol === 'CLIENTE') {
      const perfil = await this.prisma.perfilCliente.findUnique({ where: { usuarioId: usuario.id }, select: { id: true } });
      return { ...usuario, perfilCompleto: !!perfil };
    }
    return usuario;
  }

  /** DELETE /api/auth/google/vincular: el admin quita su cuenta de Google. */
  async desvincularGoogle(adminId: number): Promise<{ ok: true }> {
    const u = await this.prisma.usuario.findUnique({ where: { id: adminId }, select: { googleSub: true } });
    if (!u?.googleSub) throw new ConflictException(MENSAJES.sinGoogle);
    await this.prisma.usuario.update({ where: { id: adminId }, data: { googleSub: null, correo: null } });
    return { ok: true };
  }

  listarCajerosActivos(): Promise<CajeroLogin[]> {
    return this.prisma.usuario.findMany({
      where: { rol: 'CAJERO', activo: true },
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
    });
  }

  /**
   * Revisa bloqueo, compara la clave y lleva el contador de intentos.
   * Clave correcta → reinicia contador. Incorrecta → suma; al llegar a 5 bloquea 5 minutos (responde 423).
   */
  private async verificarClave(
    u: UsuarioCredenciales,
    hash: string,
    clave: string,
    mensajeError: string,
  ): Promise<void> {
    const ahora = this.reloj.ahora();
    if (u.bloqueadoHasta && u.bloqueadoHasta > ahora) throw new BloqueadoException();

    const correcta = await argon2.verify(hash, clave);
    if (!correcta) {
      const { intentosFallidos } = await this.prisma.usuario.update({
        where: { id: u.id },
        data: { intentosFallidos: { increment: 1 } },
        select: { intentosFallidos: true },
      });
      if (intentosFallidos >= MAX_INTENTOS) {
        await this.prisma.usuario.update({
          where: { id: u.id },
          data: { intentosFallidos: 0, bloqueadoHasta: new Date(ahora.getTime() + MINUTOS_BLOQUEO * 60_000) },
        });
        throw new BloqueadoException();
      }
      throw new UnauthorizedException(mensajeError);
    }

    if (u.intentosFallidos !== 0 || u.bloqueadoHasta !== null) {
      await this.prisma.usuario.update({
        where: { id: u.id },
        data: { intentosFallidos: 0, bloqueadoHasta: null },
      });
    }
  }

  async emitirSesion(u: Pick<UsuarioCredenciales, 'id' | 'nombre' | 'rol' | 'activo'>, via: ViaSesion): Promise<RespuestaLogin> {
    if (!u.activo) throw new UnauthorizedException(MENSAJES.desactivado);
    const contenido: ContenidoToken = { sub: u.id, rol: u.rol, via };
    const token = await this.jwt.signAsync(contenido, { expiresIn: DURACION_TOKEN_SEGUNDOS[u.rol] });
    return { token, usuario: { id: u.id, nombre: u.nombre, rol: u.rol } };
  }
}

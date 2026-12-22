import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { CLAVE_PUBLICO, PeticionConUsuario } from './decoradores';
import { MENSAJES } from './mensajes';
import type { ContenidoToken } from './auth.service';
import { esCorreoAdmin } from './google/config-google';

/**
 * Guard global: valida el JWT y, en CADA petición, que el usuario exista y siga activo
 * (SPEC-002: un cajero desactivado pierde acceso al instante).
 */
@Injectable()
export class AutenticacionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const publico = this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, [ctx.getHandler(), ctx.getClass()]);
    if (publico) return true;

    const peticion = ctx.switchToHttp().getRequest<PeticionConUsuario>();
    const token = this.extraerToken(peticion);
    if (!token) throw new UnauthorizedException(MENSAJES.sinSesion);

    let contenido: ContenidoToken;
    try {
      contenido = await this.jwt.verifyAsync<ContenidoToken>(token);
    } catch {
      throw new UnauthorizedException(MENSAJES.sesionVencida);
    }
    // Solo tokens de sesión: los que tienen audiencia (estado de OAuth) o no traen usuario no sirven.
    if (contenido.aud !== undefined || !Number.isInteger(contenido.sub)) {
      throw new UnauthorizedException(MENSAJES.sesionVencida);
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: contenido.sub },
      select: { id: true, nombre: true, rol: true, activo: true, correo: true },
    });
    if (!usuario || !usuario.activo) throw new UnauthorizedException(MENSAJES.desactivado);
    // SPEC-009: una sesión de admin abierta con Google vale solo mientras su correo siga en ADMIN_EMAILS.
    if (usuario.rol === 'ADMIN' && contenido.via === 'google' && !esCorreoAdmin(usuario.correo)) {
      throw new UnauthorizedException(MENSAJES.adminSinPermiso);
    }

    peticion.usuario = { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol };
    return true;
  }

  private extraerToken(peticion: PeticionConUsuario): string | undefined {
    const cabecera = peticion.headers['authorization'];
    if (typeof cabecera !== 'string') return undefined;
    const [tipo, valor] = cabecera.split(' ');
    return tipo === 'Bearer' && valor ? valor : undefined;
  }
}

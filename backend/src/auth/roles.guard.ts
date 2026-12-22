import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Rol } from '@el-trigal/shared';
import { CLAVE_PUBLICO, CLAVE_ROLES, PeticionConUsuario } from './decoradores';
import { MENSAJES } from './mensajes';

/** Guard global: corre después de AutenticacionGuard y aplica @Roles(...). */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    // Una ruta @Publico() no exige rol aunque su clase tenga @Roles (p. ej. la foto pública del negocio).
    if (this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, [ctx.getHandler(), ctx.getClass()])) return true;
    const roles = this.reflector.getAllAndOverride<Rol[] | undefined>(CLAVE_ROLES, [ctx.getHandler(), ctx.getClass()]);
    if (!roles || roles.length === 0) return true;
    const usuario = ctx.switchToHttp().getRequest<PeticionConUsuario>().usuario;
    if (!usuario || !roles.includes(usuario.rol)) throw new ForbiddenException(MENSAJES.sinPermiso);
    return true;
  }
}

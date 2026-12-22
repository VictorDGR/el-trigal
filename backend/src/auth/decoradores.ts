import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Rol, UsuarioSesion } from '@el-trigal/shared';

export const CLAVE_PUBLICO = 'publico';
export const CLAVE_ROLES = 'roles';

/** La ruta no requiere sesión. */
export const Publico = () => SetMetadata(CLAVE_PUBLICO, true);

/** La ruta solo la pueden usar estos roles. */
export const Roles = (...roles: Rol[]) => SetMetadata(CLAVE_ROLES, roles);

export interface PeticionConUsuario {
  headers: Record<string, string | string[] | undefined>;
  usuario?: UsuarioSesion;
}

/** Usuario con sesión, cargado por AutenticacionGuard. */
export const UsuarioActual = createParamDecorator((_dato: unknown, ctx: ExecutionContext): UsuarioSesion => {
  const usuario = ctx.switchToHttp().getRequest<PeticionConUsuario>().usuario;
  if (!usuario) throw new Error('UsuarioActual usado en una ruta sin AutenticacionGuard');
  return usuario;
});

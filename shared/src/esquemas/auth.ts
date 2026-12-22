import { z } from 'zod';

export const ROLES = ['ADMIN', 'CAJERO', 'CLIENTE'] as const;
export type Rol = (typeof ROLES)[number];

/** Cómo se abrió la sesión (va en el JWT; SPEC-009). */
export type ViaSesion = 'pin' | 'password' | 'google';

/** Datos públicos del usuario con sesión (nunca incluye hashes). */
export interface UsuarioSesion {
  id: number;
  nombre: string;
  rol: Rol;
}

/** Respuesta de GET /api/auth/yo (SPEC-009 agrega datos según el rol). */
export interface UsuarioYo extends UsuarioSesion {
  /** Solo ADMIN: correo de Google vinculado, o null. */
  googleVinculado?: string | null;
  /** Solo CLIENTE: ya completó su perfil del portal. */
  perfilCompleto?: boolean;
}

export interface RespuestaLogin {
  token: string;
  usuario: UsuarioSesion;
}

export const LARGO_MINIMO_PASSWORD = 8;
const LARGO_MAXIMO_PASSWORD = 128;

export const PinSchema = z
  .string({ error: 'Escribe el PIN' })
  .regex(/^\d{4,6}$/, { error: 'El PIN debe tener de 4 a 6 dígitos' });

const passwordNuevaSchema = z
  .string({ error: 'Escribe la contraseña nueva' })
  .min(LARGO_MINIMO_PASSWORD, { error: `La contraseña nueva debe tener al menos ${LARGO_MINIMO_PASSWORD} caracteres` })
  .max(LARGO_MAXIMO_PASSWORD, { error: `La contraseña nueva no puede tener más de ${LARGO_MAXIMO_PASSWORD} caracteres` });

export const LoginAdminSchema = z.object({
  usuario: z.string({ error: 'Escribe tu usuario' }).trim().min(1, { error: 'Escribe tu usuario' }),
  password: z
    .string({ error: 'Escribe tu contraseña' })
    .min(1, { error: 'Escribe tu contraseña' })
    .max(LARGO_MAXIMO_PASSWORD, { error: 'Usuario o contraseña incorrectos' }),
});
export type LoginAdminEntrada = z.infer<typeof LoginAdminSchema>;

export const LoginPinSchema = z.object({
  cajeroId: z
    .number({ error: 'Selecciona tu nombre' })
    .int({ error: 'Selecciona tu nombre' })
    .positive({ error: 'Selecciona tu nombre' }),
  pin: PinSchema,
});
export type LoginPinEntrada = z.infer<typeof LoginPinSchema>;

export const CambioPasswordAdminSchema = z
  .object({
    passwordActual: z
      .string({ error: 'Escribe tu contraseña actual' })
      .min(1, { error: 'Escribe tu contraseña actual' })
      .max(LARGO_MAXIMO_PASSWORD, { error: 'La contraseña actual no es correcta' }),
    passwordNueva: passwordNuevaSchema,
  })
  .refine((d) => d.passwordNueva !== d.passwordActual, {
    error: 'La contraseña nueva debe ser distinta de la actual',
    path: ['passwordNueva'],
  });
export type CambioPasswordAdminEntrada = z.infer<typeof CambioPasswordAdminSchema>;

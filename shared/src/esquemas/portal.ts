import { z } from 'zod';

/** SPEC-009: portal del cliente (perfil, vínculo con un Cliente, solicitudes y cuentas). */

export const MENSAJE_CELULAR = 'El celular debe tener 8 dígitos y empezar con 6 o 7 (puedes escribir +591 adelante)';

/**
 * Normaliza un celular de Bolivia: quita espacios, guiones, puntos y paréntesis, y el prefijo
 * +591 / 591 cuando quedan 11 dígitos. Devuelve los 8 dígitos o null si no es un celular válido.
 */
export function normalizarCelular(texto: string): string | null {
  let d = texto.trim().replace(/[\s\-.()]/g, '');
  if (d.startsWith('+')) {
    if (!d.startsWith('+591')) return null;
    d = d.slice(1);
  }
  if (/^591\d{8}$/.test(d)) d = d.slice(3);
  return /^[67]\d{7}$/.test(d) ? d : null;
}

const texto = (campo: string, min: number, max: number) =>
  z
    .string({ error: `Escribe ${campo}` })
    .trim()
    .min(min, { error: `${mayuscula(campo)} debe tener entre ${min} y ${max} caracteres` })
    .max(max, { error: `${mayuscula(campo)} debe tener entre ${min} y ${max} caracteres` });

function mayuscula(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export const CelularSchema = z
  .string({ error: 'Escribe tu celular' })
  .transform((t, ctx) => {
    const n = normalizarCelular(t);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: MENSAJE_CELULAR });
      return z.NEVER;
    }
    return n;
  });

export const PerfilClienteSchema = z.object({
  nombre: texto('el nombre', 2, 80),
  celular: CelularSchema,
  nombreTienda: texto('el nombre de la tienda', 2, 80),
});
export type PerfilClienteEntrada = z.infer<typeof PerfilClienteSchema>;

export const SolicitarVinculoSchema = z.discriminatedUnion(
  'yaCompro',
  [
    z.object({ yaCompro: z.literal(false) }),
    z.object({
      yaCompro: z.literal(true),
      nota: z
        .string({ error: 'La nota debe ser texto' })
        .trim()
        .max(200, { error: 'La nota puede tener hasta 200 caracteres' })
        .optional()
        .transform((t) => (t ? t : undefined)),
    }),
  ],
  { error: 'Indica si ya compras en El Trigal' },
);
export type SolicitarVinculoEntrada = z.infer<typeof SolicitarVinculoSchema>;

export const AprobarVinculoSchema = z.object({
  clienteId: z
    .number({ error: 'Elige el cliente' })
    .int({ error: 'Elige el cliente' })
    .positive({ error: 'Elige el cliente' }),
});
export type AprobarVinculoEntrada = z.infer<typeof AprobarVinculoSchema>;

export const RechazarVinculoSchema = z.object({
  comentario: z
    .string({ error: 'Escribe un comentario para el cliente' })
    .trim()
    .min(5, { error: 'Escribe un comentario para el cliente' })
    .max(200, { error: 'El comentario puede tener hasta 200 caracteres' }),
});
export type RechazarVinculoEntrada = z.infer<typeof RechazarVinculoSchema>;

export const CambiarCuentaPortalSchema = z.object({
  activo: z.boolean({ error: 'Indica si la cuenta queda activa' }),
});
export type CambiarCuentaPortalEntrada = z.infer<typeof CambiarCuentaPortalSchema>;

export type EstadoVinculo = 'SIN_CLIENTE' | 'PENDIENTE' | 'VINCULADO' | 'RECHAZADA';

export interface PerfilClienteApi {
  nombre: string;
  celular: string;
  nombreTienda: string;
}

/** GET /api/portal/perfil */
export interface MiPerfilApi {
  correo: string | null;
  /** Nombre que entregó Google (para prellenar el formulario la primera vez). */
  nombreGoogle: string;
  perfil: PerfilClienteApi | null;
  vinculo: { estado: EstadoVinculo; comentarioAdmin?: string | null };
}

export interface CoincidenciaClienteApi {
  id: number;
  nombre: string;
  celular: string | null;
}

/** GET /api/vinculos */
export interface SolicitudVinculoApi {
  id: number;
  creadaEn: string;
  nota: string | null;
  estado: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
  perfil: PerfilClienteApi & { correo: string | null };
  coincidencias: CoincidenciaClienteApi[];
}

/** GET /api/cuentas-portal */
export interface CuentaPortalApi {
  usuarioId: number;
  nombre: string;
  correo: string | null;
  nombreTienda: string | null;
  activo: boolean;
  vinculo: EstadoVinculo;
  clienteId: number | null;
}

/** Códigos de error del ingreso con Google (van en el fragmento #error=…). */
export const ERRORES_GOOGLE = {
  cancelado: 'Cancelaste el ingreso con Google.',
  estado_invalido: 'El ingreso tardó demasiado o se abrió en otra ventana. Inténtalo de nuevo.',
  correo_no_verificado: 'Tu correo de Google no está verificado.',
  admin_sin_vincular: 'Este correo de administrador aún no está vinculado. Entra con tu contraseña y vincúlalo en Mi cuenta.',
  admin_sin_permiso: 'Este correo ya no tiene acceso de administrador.',
  desactivado: 'Tu usuario fue desactivado',
  google_fallo: 'No pudimos conectar con Google. Inténtalo de nuevo en un momento.',
  vincular_no_permitido: 'Ese correo no está autorizado como administrador (ADMIN_EMAILS).',
  vincular_ocupado: 'Esa cuenta de Google ya está vinculada a otro usuario.',
} as const;
export type CodigoErrorGoogle = keyof typeof ERRORES_GOOGLE;

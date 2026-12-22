import { z } from 'zod';

export const ESTADOS_SOLICITUD = ['PENDIENTE', 'APROBADA', 'RECHAZADA'] as const;
export type EstadoSolicitud = (typeof ESTADOS_SOLICITUD)[number];

const motivo = z
  .string({ error: 'Escribe el motivo' })
  .trim()
  .min(3, { error: 'Escribe el motivo (al menos 3 letras)' })
  .max(300, { error: 'El motivo no puede tener más de 300 caracteres' });

export const SolicitarAnulacionSchema = z.object({ motivo });
export type SolicitarAnulacionEntrada = z.infer<typeof SolicitarAnulacionSchema>;

/** Anulación directa del admin: también exige motivo. */
export const AnularVentaSchema = z.object({ motivo });
export type AnularVentaEntrada = z.infer<typeof AnularVentaSchema>;

export const ResolverSolicitudSchema = z.object({
  comentario: z
    .string({ error: 'El comentario debe ser texto' })
    .trim()
    .max(300, { error: 'El comentario no puede tener más de 300 caracteres' })
    .optional()
    .transform((t) => (t ? t : undefined)),
});
export type ResolverSolicitudEntrada = z.infer<typeof ResolverSolicitudSchema>;

export const FiltroAnulacionesSchema = z.object({
  estado: z.enum(ESTADOS_SOLICITUD, { error: 'Estado inválido' }).optional(),
});
export type FiltroAnulaciones = z.infer<typeof FiltroAnulacionesSchema>;

/** Resumen de la última solicitud de anulación de una venta. */
export interface AnulacionResumenApi {
  id: number;
  estado: EstadoSolicitud;
  motivo: string;
  comentarioAdmin: string | null;
}

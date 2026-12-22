import { z } from 'zod';
import { PinSchema } from './auth';

const nombreSchema = z
  .string({ error: 'Escribe el nombre' })
  .trim()
  .min(1, { error: 'Escribe el nombre' })
  .max(60, { error: 'El nombre no puede tener más de 60 caracteres' });

export const CrearCajeroSchema = z.object({
  nombre: nombreSchema,
  pin: PinSchema,
});
export type CrearCajeroEntrada = z.infer<typeof CrearCajeroSchema>;

export const EditarCajeroSchema = z
  .object({
    nombre: nombreSchema.optional(),
    pin: PinSchema.optional(),
    activo: z.boolean({ error: 'Valor de activo inválido' }).optional(),
  })
  .refine((d) => d.nombre !== undefined || d.pin !== undefined || d.activo !== undefined, {
    error: 'No hay cambios para guardar',
  });
export type EditarCajeroEntrada = z.infer<typeof EditarCajeroSchema>;

/** Cajero tal como lo ve el admin (sin PIN ni hash). */
export interface CajeroAdmin {
  id: number;
  nombre: string;
  activo: boolean;
}

/** Cajero en la pantalla de login. */
export interface CajeroLogin {
  id: number;
  nombre: string;
}

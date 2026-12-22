import { z } from 'zod';
import { esFechaValida } from '../fecha-negocio';

/** Texto opcional: vacío → undefined al crear. */
const opcional = (campo: string, max: number) =>
  z
    .string({ error: `${campo} debe ser texto` })
    .trim()
    .max(max, { error: `${campo} no puede tener más de ${max} caracteres` })
    .optional()
    .transform((t) => (t ? t : undefined));

/** Texto editable: vacío → null (borra el dato). */
const editable = (campo: string, max: number) =>
  z
    .string({ error: `${campo} debe ser texto` })
    .trim()
    .max(max, { error: `${campo} no puede tener más de ${max} caracteres` })
    .nullable()
    .optional()
    .transform((t) => (t === undefined ? undefined : t ? t : null));

const nombre = z
  .string({ error: 'Escribe el nombre del cliente' })
  .trim()
  .min(1, { error: 'Escribe el nombre del cliente' })
  .max(80, { error: 'El nombre no puede tener más de 80 caracteres' });

export const CrearClienteSchema = z.object({
  nombre,
  celular: opcional('El celular', 20),
  ciNit: opcional('El CI/NIT', 20),
  direccionTienda: opcional('La dirección', 150),
  /** true = crear aunque ya exista otro con el mismo celular o CI/NIT. */
  forzar: z.boolean().optional().default(false),
});
export type CrearClienteEntrada = z.infer<typeof CrearClienteSchema>;

export const EditarClienteSchema = z
  .object({
    nombre: nombre.optional(),
    celular: editable('El celular', 20),
    ciNit: editable('El CI/NIT', 20),
    direccionTienda: editable('La dirección', 150),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), { error: 'No hay cambios para guardar' });
export type EditarClienteEntrada = z.infer<typeof EditarClienteSchema>;

const fechaOpcional = z.string().refine(esFechaValida, { error: 'La fecha debe tener el formato AAAA-MM-DD' }).optional();

/** q: texto a buscar. desde/hasta (juntos): agrega estadísticas de compras en ese rango (SPEC-007 §4). */
export const BuscarClientesSchema = z
  .object({
    q: z.string().trim().max(50, { error: 'Búsqueda demasiado larga' }).optional(),
    desde: fechaOpcional,
    hasta: fechaOpcional,
  })
  .refine((f) => !f.desde || !f.hasta || f.desde <= f.hasta, { error: 'La fecha "desde" no puede ser posterior a "hasta"' });
export type BuscarClientes = z.infer<typeof BuscarClientesSchema>;

export interface ClienteApi {
  id: number;
  nombre: string;
  celular: string | null;
  ciNit: string | null;
  direccionTienda: string | null;
}

/** Cuerpo del 409 por posible duplicado. */
export interface DuplicadoClienteApi {
  statusCode: 409;
  message: string;
  existente: ClienteApi;
}

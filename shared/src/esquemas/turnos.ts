import { z } from 'zod';
import { MONTO_MAXIMO_CENTAVOS } from '../dinero';
import { esFechaValida } from '../fecha-negocio';
import type { ResumenTurno } from '../arqueo';

const montoCentavos = (campo: string) =>
  z
    .number({ error: `${campo} debe ser un número` })
    .int({ error: `${campo} debe estar en centavos enteros` })
    .min(0, { error: `${campo} no puede ser negativo` })
    .max(MONTO_MAXIMO_CENTAVOS, { error: `${campo} es demasiado grande` });

export const AbrirTurnoSchema = z.object({
  efectivoInicialCentavos: montoCentavos('El efectivo inicial'),
});
export type AbrirTurnoEntrada = z.infer<typeof AbrirTurnoSchema>;

export const CerrarTurnoSchema = z.object({
  efectivoContadoCentavos: montoCentavos('El efectivo contado'),
  observacion: z
    .string({ error: 'La observación debe ser texto' })
    .trim()
    .max(300, { error: 'La observación no puede tener más de 300 caracteres' })
    .optional()
    .transform((t) => (t ? t : undefined)),
});
export type CerrarTurnoEntrada = z.infer<typeof CerrarTurnoSchema>;

const fechaFiltro = z
  .string()
  .refine(esFechaValida, { error: 'La fecha debe tener el formato AAAA-MM-DD' })
  .optional();

/** Filtros de GET /api/turnos (vienen como texto en la URL). */
export const FiltroTurnosSchema = z
  .object({
    desde: fechaFiltro,
    hasta: fechaFiltro,
    cajeroId: z
      .string()
      .regex(/^[1-9]\d*$/, { error: 'Cajero inválido' })
      .transform(Number)
      .optional(),
  })
  .refine((f) => !f.desde || !f.hasta || f.desde <= f.hasta, {
    error: 'La fecha "desde" no puede ser posterior a "hasta"',
  });
export type FiltroTurnos = z.infer<typeof FiltroTurnosSchema>;

export type EstadoTurno = 'ABIERTO' | 'CERRADO';

/** Turno tal como lo devuelve la API (fechas en ISO). */
export interface TurnoApi {
  id: number;
  cajeroId: number;
  estado: EstadoTurno;
  abiertoEn: string;
  efectivoInicialCentavos: number;
  cerradoEn: string | null;
  efectivoEsperadoCentavos: number | null;
  efectivoContadoCentavos: number | null;
  diferenciaCentavos: number | null;
  observacionCierre: string | null;
}

export interface TurnoAdminApi extends TurnoApi {
  cajeroNombre: string;
}

export interface ResultadoCierre extends ResumenTurno {
  turno: TurnoApi;
  efectivoContadoCentavos: number;
  diferenciaCentavos: number;
}

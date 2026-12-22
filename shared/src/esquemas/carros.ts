import { z } from 'zod';
import { calcularTotalCarro } from '../carros';
import { esFechaValida } from '../fecha-negocio';

export const MAX_PANES_POR_LATA = 200;
const MAX_LATAS = 500;

const entero = (campo: string) =>
  z.number({ error: `${campo} debe ser un número` }).int({ error: `${campo} debe ser un número entero` });

export const camposLatas = {
  tipoPanId: entero('El tipo de pan').positive({ error: 'Elige el tipo de pan' }),
  latasCompletas: entero('Las latas completas')
    .min(0, { error: 'Las latas completas no pueden ser negativas' })
    .max(MAX_LATAS, { error: `No más de ${MAX_LATAS} latas por carro` }),
  panesPorLata: entero('Los panes por lata')
    .min(1, { error: 'Los panes por lata deben ser al menos 1' })
    .max(MAX_PANES_POR_LATA, { error: `No más de ${MAX_PANES_POR_LATA} panes por lata` }),
  panesUltimaLata: entero('La última lata').min(0, { error: 'La última lata no puede ser negativa' }),
};

export const MENSAJE_ULTIMA_LATA = 'La última lata debe tener menos panes que una lata completa';
export const MENSAJE_CARRO_VACIO = 'El carro debe tener al menos 1 pan';

/** Reglas de SPEC-005: panesUltimaLata < panesPorLata y total > 0. */
export function problemaLatas(d: { latasCompletas: number; panesPorLata: number; panesUltimaLata: number }): string | null {
  if (d.panesUltimaLata >= d.panesPorLata) return MENSAJE_ULTIMA_LATA;
  if (calcularTotalCarro(d) <= 0) return MENSAJE_CARRO_VACIO;
  return null;
}

export const FechaSchema = z.string({ error: 'Elige la fecha' }).refine(esFechaValida, {
  error: 'La fecha debe tener el formato AAAA-MM-DD',
});

export const CrearCarroSchema = z
  .object({
    fecha: FechaSchema,
    ...camposLatas,
    panesUltimaLata: camposLatas.panesUltimaLata.optional().default(0),
  })
  .superRefine((d, ctx) => {
    const problema = problemaLatas(d);
    if (problema) ctx.addIssue({ code: 'custom', message: problema, path: ['panesUltimaLata'] });
  });
export type CrearCarroEntrada = z.infer<typeof CrearCarroSchema>;

/** PATCH: cambia uno o más campos; la fecha no se cambia (el número es por fecha). */
export const EditarCarroSchema = z
  .object({
    tipoPanId: camposLatas.tipoPanId.optional(),
    latasCompletas: camposLatas.latasCompletas.optional(),
    panesPorLata: camposLatas.panesPorLata.optional(),
    panesUltimaLata: camposLatas.panesUltimaLata.optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), { error: 'No hay cambios para guardar' });
export type EditarCarroEntrada = z.infer<typeof EditarCarroSchema>;

/** ?fecha= opcional en GET /api/carros y /api/stock */
export const FiltroFechaSchema = z.object({ fecha: FechaSchema.optional() });
export type FiltroFecha = z.infer<typeof FiltroFechaSchema>;

export interface CarroApi {
  id: number;
  fecha: string;
  numeroDelDia: number;
  tipoPanId: number;
  tipoPanNombre: string;
  latasCompletas: number;
  panesPorLata: number;
  panesUltimaLata: number;
  totalPanes: number;
  registradoPorNombre: string;
  registradoEn: string;
}

export interface StockTipoApi {
  tipoPanId: number;
  nombre: string;
  producido: number;
  entregado: number;
  queda: number;
}

export interface StockApi {
  fecha: string;
  tipos: StockTipoApi[];
}

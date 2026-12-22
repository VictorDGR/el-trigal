import { z } from 'zod';

export const ModoVentaSchema = z.enum(['CANTIDAD', 'BOLIVIANOS'], {
  error: 'El modo debe ser CANTIDAD o BOLIVIANOS',
});

export const LineaVentaSchema = z.object({
  tipoPanId: z
    .number({ error: 'Selecciona un tipo de pan' })
    .int({ error: 'Tipo de pan inválido' })
    .positive({ error: 'Tipo de pan inválido' }),
  modo: ModoVentaSchema,
  valor: z
    .number({ error: 'Ingresa una cantidad válida' })
    .int({ error: 'Ingresa una cantidad válida' })
    .positive({ error: 'Ingresa una cantidad válida' })
    .max(10_000_000, { error: 'Ingresa una cantidad válida' }),
});

export type LineaVentaEntrada = z.infer<typeof LineaVentaSchema>;

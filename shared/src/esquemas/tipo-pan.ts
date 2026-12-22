import { z } from 'zod';

const entero = (campo: string) =>
  z.number({ error: `${campo} debe ser un número` }).int({ error: `${campo} debe ser un número entero` });

export const TipoPanSchema = z.object({
  nombre: z.string({ error: 'El nombre es obligatorio' }).trim().min(1, { error: 'El nombre es obligatorio' }),
  precioCentavos: entero('El precio').positive({ error: 'El precio debe ser mayor que cero' }),
  vendajePorcentaje: entero('El vendaje')
    .min(0, { error: 'El vendaje no puede ser negativo' })
    .max(100, { error: 'El vendaje no puede ser mayor que 100 %' }),
  umbralVendajeCentavos: entero('El umbral de vendaje').min(0, {
    error: 'El umbral de vendaje no puede ser negativo',
  }),
  panesPorLata: entero('Los panes por lata').positive({ error: 'Los panes por lata deben ser mayor que cero' }),
});

export type TipoPanEntrada = z.infer<typeof TipoPanSchema>;

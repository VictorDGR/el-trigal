import { z } from 'zod';
import { LineaVentaSchema } from './linea-venta';
import type { ModoVenta, ResultadoLinea } from '../calculo-venta';
import type { AnulacionResumenApi, EstadoSolicitud } from './anulaciones';

export const METODOS_PAGO = ['EFECTIVO', 'QR'] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

/** Cuerpo de POST /api/ventas y /api/ventas/previsualizar. Nunca lleva montos: el backend recalcula. */
export const CrearVentaSchema = z
  .object({
    lineas: z
      .array(LineaVentaSchema, { error: 'Agrega al menos un tipo de pan' })
      .min(1, { error: 'Agrega al menos un tipo de pan' })
      .max(10, { error: 'Demasiadas líneas en la venta' }),
    clienteId: z
      .number({ error: 'Cliente inválido' })
      .int({ error: 'Cliente inválido' })
      .positive({ error: 'Cliente inválido' })
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    metodoPago: z.enum(METODOS_PAGO, { error: 'El pago debe ser EFECTIVO o QR' }),
    /** SPEC-012: la venta entrega esta reserva (opcional). */
    reservaId: z.number({ error: 'Reserva inválida' }).int({ error: 'Reserva inválida' }).positive({ error: 'Reserva inválida' }).optional(),
    /** SPEC-015: UUID del dispositivo (opcional); con él la venta es idempotente. */
    uuid: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, { error: 'Identificador inválido' }).optional(),
  })
  .refine((v) => new Set(v.lineas.map((l) => l.tipoPanId)).size === v.lineas.length, {
    error: 'Cada tipo de pan puede ir una sola vez',
    path: ['lineas'],
  });
export type CrearVentaEntrada = z.infer<typeof CrearVentaSchema>;

/** Tipo de pan tal como lo devuelve GET /api/tipos-pan. */
export interface TipoPanApi {
  id: number;
  nombre: string;
  precioCentavos: number;
  vendajePorcentaje: number;
  umbralVendajeCentavos: number;
  panesPorLata: number;
}

export interface LineaCalculadaApi extends ResultadoLinea {
  tipoPanId: number;
  tipoPanNombre: string;
  modo: ModoVenta;
  valorIngresado: number;
  precioCentavosSnapshot: number;
  vendajePorcentajeSnapshot: number;
  umbralVendajeSnapshot: number;
}

/** Respuesta de POST /api/ventas/previsualizar. */
export interface PrevisualizacionVenta {
  lineas: LineaCalculadaApi[];
  totalCentavos: number;
  totalPanesEntregados: number;
}

export interface VentaApi extends PrevisualizacionVenta {
  id: number;
  turnoId: number;
  cajeroId: number;
  clienteId: number | null;
  fechaNegocio: string;
  creadaEn: string;
  metodoPago: MetodoPago;
  estadoPago: 'REGISTRADO_MANUAL' | 'CONFIRMADO_BANCO';
  estado: 'VALIDA' | 'ANULADA';
  cajeroNombre: string;
  clienteNombre: string | null;
  /** SPEC-012: reserva que entregó esta venta (o null). */
  reservaId?: number | null;
  /** Última solicitud de anulación (o null). */
  anulacion: AnulacionResumenApi | null;
}

/** Solicitud de anulación tal como la ve el admin. */
export interface SolicitudAnulacionApi {
  id: number;
  estado: EstadoSolicitud;
  motivo: string;
  comentarioAdmin: string | null;
  solicitadaPorNombre: string;
  creadaEn: string;
  resueltaPorNombre: string | null;
  resueltaEn: string | null;
  venta: VentaApi;
}

/** Historial de un cliente (las anuladas no suman). */
export interface HistorialClienteApi {
  ventas: VentaApi[];
  ventasValidas: number;
  totalCentavos: number;
  panesEntregados: number;
}

/** "Normal 100+15 · Hamburguesa 50" (pagados + vendaje por tipo). */
export function detalleVenta(lineas: Pick<LineaCalculadaApi, 'tipoPanNombre' | 'panesPagados' | 'panesVendaje'>[]): string {
  return lineas
    .map((l) => {
      const nombre = l.tipoPanNombre.replace(/^pan\s+/i, '');
      const corto = nombre.charAt(0).toUpperCase() + nombre.slice(1);
      return `${corto} ${l.panesPagados}${l.panesVendaje > 0 ? `+${l.panesVendaje}` : ''}`;
    })
    .join(' · ');
}

/** "Entregar: 115 panes (100 + 15 de vendaje)" / "Entregar: 10 panes". */
export function textoEntrega(r: Pick<ResultadoLinea, 'panesPagados' | 'panesVendaje' | 'panesEntregados'>): string {
  const panes = `${r.panesEntregados} ${r.panesEntregados === 1 ? 'pan' : 'panes'}`;
  return r.panesVendaje > 0 ? `${panes} (${r.panesPagados} + ${r.panesVendaje} de vendaje)` : panes;
}

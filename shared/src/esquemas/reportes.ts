import { z } from 'zod';
import { esFechaValida, formatearFechaHora, inicioDelDiaNegocio } from '../fecha-negocio';
import { formatearBs } from '../dinero';
import { METODOS_PAGO, type VentaApi } from './ventas';
import { TipoPanSchema } from './tipo-pan';

export const MAX_DIAS_RANGO = 366;

const fecha = z.string().refine(esFechaValida, { error: 'La fecha debe tener el formato AAAA-MM-DD' }).optional();
const id = (campo: string) =>
  z
    .string()
    .regex(/^[1-9]\d*$/, { error: `${campo} inválido` })
    .transform(Number)
    .optional();

const diasEntre = (desde: string, hasta: string) =>
  Math.round((inicioDelDiaNegocio(hasta).getTime() - inicioDelDiaNegocio(desde).getTime()) / 86_400_000) + 1;

/** Filtros de §3 (vienen como texto en la URL). `fecha` = atajo de SPEC-006 (desde = hasta = fecha). */
export const FiltroVentasSchema = z
  .object({
    fecha,
    desde: fecha,
    hasta: fecha,
    tipoPanId: id('Tipo de pan'),
    metodoPago: z.enum(METODOS_PAGO, { error: 'Método de pago inválido' }).optional(),
    clienteId: id('Cliente'),
    cajeroId: id('Cajero'),
    estado: z.enum(['VALIDA', 'ANULADA'], { error: 'Estado inválido' }).optional(),
  })
  .transform(({ fecha: f, ...resto }) => ({
    ...resto,
    desde: resto.desde ?? f,
    hasta: resto.hasta ?? f,
  }))
  .refine((f) => !f.desde || !f.hasta || f.desde <= f.hasta, { error: 'La fecha "desde" no puede ser posterior a "hasta"' })
  .refine((f) => !f.desde || !f.hasta || diasEntre(f.desde, f.hasta) <= MAX_DIAS_RANGO, {
    error: `El rango no puede ser mayor a ${MAX_DIAS_RANGO} días`,
  });
export type FiltroVentas = z.infer<typeof FiltroVentasSchema>;

export const TIPOS_REPORTE = [
  'ventas-por-dia',
  'ventas-por-tipo',
  'por-metodo-pago',
  'por-cliente',
  'por-cajero',
  'produccion',
  'anulaciones',
] as const;
export type TipoReporte = (typeof TIPOS_REPORTE)[number];

export const TITULOS_REPORTE: Record<TipoReporte, string> = {
  'ventas-por-dia': 'Ventas por día',
  'ventas-por-tipo': 'Ventas por tipo de pan',
  'por-metodo-pago': 'Por método de pago',
  'por-cliente': 'Por cliente',
  'por-cajero': 'Por cajero / turnos',
  produccion: 'Producción y sobrante',
  anulaciones: 'Anulaciones',
};

/** Tipo de dato de una columna: define cómo se muestra en pantalla, PDF y Excel. */
export type TipoColumna = 'texto' | 'entero' | 'dinero' | 'fecha' | 'fechaHora';
export interface ColumnaReporte {
  clave: string;
  titulo: string;
  tipo: TipoColumna;
}
export type ValorCelda = string | number | null;
export type FilaReporte = Record<string, ValorCelda>;

export interface SeccionReporte {
  titulo: string;
  columnas: ColumnaReporte[];
  filas: FilaReporte[];
  /** Fila de totales (mismas claves que las columnas). */
  totales: FilaReporte | null;
}

/** Resultado único de un reporte: de aquí salen la pantalla, el PDF y el Excel. */
export interface ReporteApi {
  tipo: TipoReporte;
  titulo: string;
  desde: string;
  hasta: string;
  generadoEn: string;
  filtros: string[];
  secciones: SeccionReporte[];
}

/** Totales del pie de la tabla de ventas (§3). */
export interface TotalesVentas {
  ventas: number;
  totalCentavos: number;
  efectivoCentavos: number;
  qrCentavos: number;
  panesPagados: number;
  panesVendaje: number;
  panesEntregados: number;
}

/**
 * Con filtro de tipo de pan, la venta aporta solo la parte de ese tipo (aprobado en SPEC-007).
 * Devuelve null si la venta no tiene ese tipo.
 */
export function recortarATipo(v: VentaApi, tipoPanId?: number): VentaApi | null {
  if (tipoPanId === undefined) return v;
  const lineas = v.lineas.filter((l) => l.tipoPanId === tipoPanId);
  if (lineas.length === 0) return null;
  return {
    ...v,
    lineas,
    totalCentavos: lineas.reduce((s, l) => s + l.montoCentavos, 0),
    totalPanesEntregados: lineas.reduce((s, l) => s + l.panesEntregados, 0),
  };
}

export function totalizarVentas(ventas: VentaApi[]): TotalesVentas {
  const t: TotalesVentas = { ventas: 0, totalCentavos: 0, efectivoCentavos: 0, qrCentavos: 0, panesPagados: 0, panesVendaje: 0, panesEntregados: 0 };
  for (const v of ventas) {
    t.ventas++;
    t.totalCentavos += v.totalCentavos;
    if (v.metodoPago === 'EFECTIVO') t.efectivoCentavos += v.totalCentavos;
    else t.qrCentavos += v.totalCentavos;
    for (const l of v.lineas) {
      t.panesPagados += l.panesPagados;
      t.panesVendaje += l.panesVendaje;
      t.panesEntregados += l.panesEntregados;
    }
  }
  return t;
}

/** PATCH /api/tipos-pan/:id: uno o más de estos campos (el nombre no se edita aquí). */
export const EditarTipoPanSchema = TipoPanSchema.pick({
  precioCentavos: true,
  vendajePorcentaje: true,
  umbralVendajeCentavos: true,
  panesPorLata: true,
})
  .partial()
  .refine((d) => Object.values(d).some((v) => v !== undefined), { error: 'No hay cambios para guardar' });
export type EditarTipoPanEntrada = z.infer<typeof EditarTipoPanSchema>;

export interface ClienteConEstadisticasApi {
  id: number;
  nombre: string;
  celular: string | null;
  ciNit: string | null;
  direccionTienda: string | null;
  compras?: number;
  totalCentavos?: number;
  ultimaVisita?: string | null;
}

/** GET /api/admin/resumen?fecha= */
export interface ResumenDiaApi {
  fecha: string;
  ventas: number;
  totalCentavos: number;
  efectivoCentavos: number;
  qrCentavos: number;
  anulacionesPendientes: number;
}

/** "2026-12-19" → "19/12/2026" */
export function formatearFecha(fecha: string): string {
  const [a, m, d] = fecha.split('-');
  return `${d}/${m}/${a}`;
}

/** Texto de una celda tal como se ve en pantalla y en el PDF. */
export function formatearCelda(valor: ValorCelda, tipo: TipoColumna): string {
  if (valor === null || valor === '') return '—';
  switch (tipo) {
    case 'dinero':
      return formatearBs(Number(valor));
    case 'entero':
      return String(valor).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    case 'fecha':
      return formatearFecha(String(valor));
    case 'fechaHora':
      return formatearFechaHora(String(valor));
    default:
      return String(valor);
  }
}

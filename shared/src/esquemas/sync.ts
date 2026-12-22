/**
 * SPEC-015 — Caja local-first: lo que comparten la caja (dispositivo) y el servidor.
 * El cálculo es siempre `calcularLinea` de /shared (§4.3, E8): el dispositivo lo usa para cobrar
 * y el servidor para verificar que nadie alteró los montos.
 */
import { z } from 'zod';
import { calcularLinea, ErrorMontoInsuficiente, ErrorValorInvalido, type ModoVenta, type ResultadoLinea } from '../calculo-venta';
import { LineaVentaSchema } from './linea-venta';
import { METODOS_PAGO, type MetodoPago, type TipoPanApi, type VentaApi } from './ventas';
import { camposLatas, problemaLatas, type CarroApi, type StockApi } from './carros';

export const LOTE_MAXIMO_SYNC = 50;
/** Más de 10 minutos de diferencia con el servidor → reloj dudoso (§8). */
export const DESFASE_MAXIMO_MS = 10 * 60_000;
/** La venta puede ser hasta 5 min "del futuro" respecto del servidor (§8). */
export const TOLERANCIA_FUTURO_MS = 5 * 60_000;
/** Cada cuánto se consulta /api/salud y se reintenta la cola (§6, §7). */
export const INTERVALO_SYNC_MS = 15_000;
/** Sin respuesta en 5 s → sin conexión (§6). */
export const TIMEOUT_CONEXION_MS = 5_000;

export const MENSAJES_SYNC = {
  loteGrande: `Lote demasiado grande (máx. ${LOTE_MAXIMO_SYNC})`,
  otroCajero: 'Solo el mismo cajero o un admin puede sincronizar estas ventas',
  turnoCerrado: 'El turno ya estaba cerrado',
  turnoAjeno: 'El turno no corresponde a este cajero',
  precioInvalido: 'Precio no válido',
  montosNoCoinciden: 'Los montos no coinciden con el cálculo',
  datosInvalidos: 'Datos de la venta no válidos',
  clienteNoEncontrado: 'Cliente no encontrado',
  tipoNoEncontrado: 'Tipo de pan no encontrado',
  necesitaConexion: 'Necesita conexión',
  avisoRechazoTurno: 'Esta venta no se pudo registrar (turno ya cerrado). Avisa al administrador',
} as const;

export const textoPendientesCerrar = (n: number) =>
  `Tienes ${n} ${n === 1 ? 'venta' : 'ventas'} sin sincronizar. Conéctate para cerrar caja`;
export const textoPendientesSalir = (n: number) =>
  `Tienes ${n} ${n === 1 ? 'venta' : 'ventas'} sin sincronizar. No cierres ni borres los datos del navegador`;
export const textoTrasCierre = (ventas: number, carros: number, fecha: string) => {
  const partes = [ventas > 0 ? `${ventas} ${ventas === 1 ? 'venta' : 'ventas'}` : null, carros > 0 ? `${carros} ${carros === 1 ? 'carro' : 'carros'}` : null].filter(Boolean);
  return `${partes.join(' y ')} del ${fecha} ${ventas + carros === 1 ? 'llegó' : 'llegaron'} después del cierre: reabre el día y vuelve a cerrarlo`;
};

// ─── UUID del dispositivo ───

const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const esUuid = (v: string) => PATRON_UUID.test(v);

/**
 * UUID v4. Por `http://IP-LOCAL` el navegador no da `crypto.randomUUID` (exige HTTPS),
 * pero sí `crypto.getRandomValues`, que es igual de aleatorio.
 */
export function generarUuid(): string {
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ─── Reloj (L2/L3) ───

/**
 * Hora real de algo creado en el dispositivo: su hora + el desfase con el servidor medido en la
 * última conexión exitosa. Sin medición → hora del dispositivo y reloj dudoso; con más de 10 min de desfase, también dudoso.
 */
export function horaCorregida(creadaEnDispositivo: string, desfaseMs: number | null): { hora: Date; relojDudoso: boolean } {
  const base = new Date(creadaEnDispositivo).getTime();
  if (desfaseMs === null) return { hora: new Date(base), relojDudoso: true };
  return { hora: new Date(base + desfaseMs), relojDudoso: Math.abs(desfaseMs) > DESFASE_MAXIMO_MS };
}

/** Desfase = hora del servidor − hora del dispositivo, tomando el punto medio del viaje de ida y vuelta. */
export function medirDesfase(antesMs: number, despuesMs: number, horaServidor: string): number {
  return Math.round(new Date(horaServidor).getTime() - (antesMs + despuesMs) / 2);
}

// ─── Venta local ───

const enteroNoNeg = z.number().int().min(0);

export const LineaVentaSyncSchema = LineaVentaSchema.extend({
  precioCentavos: z.number().int().positive(),
  vendajePorcentaje: z.number().int().min(0).max(100),
  umbralVendajeCentavos: enteroNoNeg,
  panesPagados: enteroNoNeg,
  panesVendaje: enteroNoNeg,
  panesEntregados: enteroNoNeg,
  montoCentavos: enteroNoNeg,
});
export type LineaVentaSync = z.infer<typeof LineaVentaSyncSchema>;

const FechaIsoSchema = z.iso.datetime({ offset: true, error: 'Fecha y hora inválidas' });
const DesfaseSchema = z.number().int().nullable();

export const VentaSyncSchema = z
  .object({
    uuid: z.string().refine(esUuid, { error: 'Identificador inválido' }),
    turnoId: z.number().int().positive(),
    lineas: z.array(LineaVentaSyncSchema).min(1).max(10),
    clienteId: z.number().int().positive().nullable(),
    metodoPago: z.enum(METODOS_PAGO),
    totalCentavos: enteroNoNeg,
    creadaEnDispositivo: FechaIsoSchema,
    desfaseMs: DesfaseSchema,
    /** true si se cobró sin conexión (origen OFFLINE). */
    sinConexion: z.boolean(),
  })
  .refine((v) => new Set(v.lineas.map((l) => l.tipoPanId)).size === v.lineas.length, { error: 'Cada tipo de pan puede ir una sola vez', path: ['lineas'] });
export type VentaSync = z.infer<typeof VentaSyncSchema>;

const dispositivo = z.string().max(120).optional();

export const LoteVentasSchema = z.object({
  /** Cajero dueño de las ventas (el admin puede sincronizar las de otro cajero). */
  cajeroId: z.number().int().positive(),
  dispositivo,
  ventas: z.array(VentaSyncSchema).min(1).max(LOTE_MAXIMO_SYNC, { error: MENSAJES_SYNC.loteGrande }),
});
export type LoteVentas = z.infer<typeof LoteVentasSchema>;

/** Tipo de pan con lo necesario para cobrar sin conexión. */
type TipoParaCobrar = Pick<TipoPanApi, 'id' | 'precioCentavos' | 'vendajePorcentaje' | 'umbralVendajeCentavos'>;

/**
 * Arma la venta del dispositivo con `calcularLinea` (la misma fórmula del servidor).
 * Lanza ErrorMontoInsuficiente / ErrorValorInvalido como calcularLinea.
 */
export function armarVentaLocal(d: {
  uuid: string;
  turnoId: number;
  tipos: TipoParaCobrar[];
  lineas: { tipoPanId: number; modo: ModoVenta; valor: number }[];
  clienteId: number | null;
  metodoPago: MetodoPago;
  creadaEnDispositivo: string;
  desfaseMs: number | null;
  sinConexion: boolean;
}): VentaSync {
  const lineas = d.lineas.map<LineaVentaSync>((l) => {
    const t = d.tipos.find((x) => x.id === l.tipoPanId);
    if (!t) throw new ErrorValorInvalido(MENSAJES_SYNC.tipoNoEncontrado);
    const r = calcularLinea(t, l.modo, l.valor);
    return {
      tipoPanId: t.id,
      modo: l.modo,
      valor: l.valor,
      precioCentavos: t.precioCentavos,
      vendajePorcentaje: t.vendajePorcentaje,
      umbralVendajeCentavos: t.umbralVendajeCentavos,
      ...r,
    };
  });
  return {
    uuid: d.uuid,
    turnoId: d.turnoId,
    lineas,
    clienteId: d.clienteId,
    metodoPago: d.metodoPago,
    totalCentavos: lineas.reduce((s, l) => s + l.montoCentavos, 0),
    creadaEnDispositivo: d.creadaEnDispositivo,
    desfaseMs: d.desfaseMs,
    sinConexion: d.sinConexion,
  };
}

/** El servidor recalcula cada línea con el precio del dispositivo: null si todo coincide, o el motivo del rechazo. */
export function verificarVentaSync(v: VentaSync): string | null {
  let total = 0;
  for (const l of v.lineas) {
    let r: ResultadoLinea;
    try {
      r = calcularLinea({ precioCentavos: l.precioCentavos, vendajePorcentaje: l.vendajePorcentaje, umbralVendajeCentavos: l.umbralVendajeCentavos }, l.modo, l.valor);
    } catch (e) {
      if (e instanceof ErrorMontoInsuficiente || e instanceof ErrorValorInvalido) return MENSAJES_SYNC.datosInvalidos;
      throw e;
    }
    if (r.panesPagados !== l.panesPagados || r.panesVendaje !== l.panesVendaje || r.panesEntregados !== l.panesEntregados || r.montoCentavos !== l.montoCentavos) {
      return MENSAJES_SYNC.montosNoCoinciden;
    }
    total += r.montoCentavos;
  }
  return total === v.totalCentavos ? null : MENSAJES_SYNC.montosNoCoinciden;
}

// ─── Carro local ───

export const CarroSyncSchema = z
  .object({
    uuid: z.string().refine(esUuid, { error: 'Identificador inválido' }),
    tipoPanId: camposLatas.tipoPanId,
    latasCompletas: camposLatas.latasCompletas,
    panesPorLata: camposLatas.panesPorLata,
    panesUltimaLata: camposLatas.panesUltimaLata,
    creadoEnDispositivo: FechaIsoSchema,
    desfaseMs: DesfaseSchema,
  })
  .superRefine((d, ctx) => {
    const p = problemaLatas(d);
    if (p) ctx.addIssue({ code: 'custom', message: p, path: ['panesUltimaLata'] });
  });
export type CarroSync = z.infer<typeof CarroSyncSchema>;

export const LoteCarrosSchema = z.object({
  /** Quién registró los carros en el dispositivo (el admin puede sincronizar los de otro). */
  cajeroId: z.number().int().positive(),
  dispositivo,
  carros: z.array(CarroSyncSchema).min(1).max(LOTE_MAXIMO_SYNC, { error: MENSAJES_SYNC.loteGrande }),
});
export type LoteCarros = z.infer<typeof LoteCarrosSchema>;

// ─── Respuestas ───

export type EstadoSync = 'GUARDADA' | 'YA_EXISTIA' | 'RECHAZADA';

export interface ResultadoSyncVenta {
  uuid: string;
  estado: EstadoSync;
  motivo?: string;
  venta?: VentaApi;
}
export interface ResultadoSyncCarro {
  uuid: string;
  estado: EstadoSync;
  motivo?: string;
  carro?: CarroApi;
}

/** GET /api/sync/catalogo: lo que la caja guarda para operar sin conexión (§4). */
export interface CatalogoSyncApi {
  horaServidor: string;
  fecha: string;
  diaCerrado: boolean;
  tipos: TipoPanApi[];
  clientes: { id: number; nombre: string; celular: string | null }[];
  stock: StockApi;
}

/** GET /api/salud */
export interface SaludApi {
  ok: true;
  horaServidor: string;
}

// ─── Admin → Sincronización ───

export interface RechazoSyncApi {
  id: number;
  tipo: 'VENTA' | 'CARRO';
  uuid: string;
  motivo: string;
  cajeroId: number;
  cajeroNombre: string;
  dispositivo: string | null;
  creadoEn: string;
  resuelto: boolean;
  resueltoEn: string | null;
  notaResolucion: string | null;
  ventaId: number | null;
  /** Resumen legible del payload (sin tener que leer el JSON). */
  resumen: { hora: string | null; totalCentavos: number | null; metodoPago: MetodoPago | null; detalle: string };
  /** Solo ventas: si el cajero tiene un turno abierto ahora (para "Registrar en su turno abierto"). */
  turnoAbiertoId: number | null;
}

export const ResolverRechazoSchema = z.object({
  nota: z.string({ error: 'Escribe una nota' }).trim().min(3, { error: 'Escribe una nota (mínimo 3 letras)' }).max(300, { error: 'Máximo 300 caracteres' }),
});
export type ResolverRechazoEntrada = z.infer<typeof ResolverRechazoSchema>;

export const RegistrarRechazoSchema = ResolverRechazoSchema.extend({
  destino: z.enum(['TURNO_ABIERTO', 'AJUSTE'], { error: 'Elige dónde registrarla' }),
});
export type RegistrarRechazoEntrada = z.infer<typeof RegistrarRechazoSchema>;

export interface VentaMarcadaApi {
  id: number;
  fechaNegocio: string;
  creadaEn: string;
  cajeroNombre: string;
  totalCentavos: number;
  origen: 'ONLINE' | 'OFFLINE';
  diferenciaPrecio: boolean;
  diferenciaPrecioCentavos: number | null;
  relojDudoso: boolean;
  sincronizadaTrasCierre: boolean;
}

export interface ListaSyncAdminApi {
  rechazos: RechazoSyncApi[];
  marcadas: VentaMarcadaApi[];
  pendientes: number;
}

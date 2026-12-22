import { z } from 'zod';
import { calcularLinea, type TipoPanCalculo } from '../calculo-venta';
import { fechaNegocio } from '../fecha-negocio';
import { NOMBRES_DIAS, type DiaHorario } from './negocio';

/** SPEC-011: reservas. Reglas puras (las usan el backend y el portal). */

export const ESTADOS_RESERVA = ['PENDIENTE', 'CONFIRMADA', 'ENTREGADA', 'CANCELADA', 'RECHAZADA', 'VENCIDA'] as const;
export type EstadoReserva = (typeof ESTADOS_RESERVA)[number];
export const ESTADOS_ACTIVOS: EstadoReserva[] = ['PENDIENTE', 'CONFIRMADA'];

// ─── Configuración (P1–P7) ───

export interface ConfiguracionReservas {
  reservasActivas: boolean;
  reservaMaxPanes: number;
  reservaAnticipacionMin: number;
  reservaDiasMaximos: number;
  reservaToleranciaMin: number;
  reservaCancelarHastaMin: number;
  reservaMaxActivasPorDia: number;
  /** { "<tipoPanId>": cupo diario para días futuros } */
  reservaCupoFuturo: Record<string, number>;
  /** SPEC-012 R7: minutos de una reserva pendiente antes de repetir el aviso en la caja. */
  reservaRecordatorioMin: number;
}

export const RESERVAS_POR_DEFECTO: Omit<ConfiguracionReservas, 'reservaCupoFuturo'> = {
  reservasActivas: true,
  reservaMaxPanes: 200,
  reservaAnticipacionMin: 30,
  reservaDiasMaximos: 1,
  reservaToleranciaMin: 30,
  reservaCancelarHastaMin: 30,
  reservaMaxActivasPorDia: 2,
  reservaRecordatorioMin: 5,
};

/** Cupo inicial por tipo (P2): 150 para hamburguesa, 300 para los demás. */
export function cupoPorDefecto(tipos: { id: number; nombre: string }[]): Record<string, number> {
  return Object.fromEntries(tipos.map((t) => [String(t.id), /hamburgues/i.test(t.nombre) ? 150 : 300]));
}

const entero = (campo: string, min: number, max: number, plural = false) => {
  const verbo = plural ? 'deben' : 'debe';
  return z
    .number({ error: `${campo} ${verbo} ser un número` })
    .int({ error: `${campo} ${verbo} ser un número entero` })
    .min(min, { error: `${campo} ${verbo} estar entre ${min} y ${max}` })
    .max(max, { error: `${campo} ${verbo} estar entre ${min} y ${max}` });
};

export const ConfiguracionReservasSchema = z.object({
  reservasActivas: z.boolean({ error: 'Indica si las reservas están activas' }),
  reservaMaxPanes: entero('El máximo de panes', 1, 2000),
  reservaAnticipacionMin: entero('La anticipación mínima (minutos)', 0, 720),
  reservaDiasMaximos: entero('Los días máximos', 0, 3, true),
  reservaToleranciaMin: entero('La tolerancia (minutos)', 0, 240),
  reservaCancelarHastaMin: entero('El tiempo para cancelar (minutos)', 0, 720),
  reservaMaxActivasPorDia: entero('El máximo de reservas por día', 1, 10),
  reservaRecordatorioMin: entero('El recordatorio (minutos)', 1, 60),
  reservaCupoFuturo: z.record(
    z.string().regex(/^\d+$/, { error: 'Tipo de pan no válido' }),
    z.number({ error: 'El cupo debe ser un número entero de 0 a 5000' }).int({ error: 'El cupo debe ser un número entero de 0 a 5000' }).min(0, { error: 'El cupo debe ser un número entero de 0 a 5000' }).max(5000, { error: 'El cupo debe ser un número entero de 0 a 5000' }),
  ),
});

// ─── Pedido del cliente ───

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

const LineasSchema = z
  .array(
    z.object({
      tipoPanId: z.number({ error: 'Tipo de pan no disponible' }).int().positive({ error: 'Tipo de pan no disponible' }),
      cantidad: z
        .number({ error: 'La cantidad debe ser un número entero mayor que cero' })
        .int({ error: 'La cantidad debe ser un número entero mayor que cero' })
        .positive({ error: 'La cantidad debe ser un número entero mayor que cero' }),
    }),
    { error: 'Elige al menos un tipo de pan' },
  )
  .min(1, { error: 'Elige al menos un tipo de pan' })
  .max(5, { error: 'Demasiadas líneas' })
  .refine((l) => new Set(l.map((x) => x.tipoPanId)).size === l.length, { error: 'Cada tipo de pan va una sola vez' });

export const EstimarReservaSchema = z.object({
  fecha: z.string({ error: 'Elige el día' }).regex(FECHA, { error: 'Elige el día' }),
  lineas: LineasSchema,
});
export type EstimarReservaEntrada = z.infer<typeof EstimarReservaSchema>;

export const CrearReservaSchema = EstimarReservaSchema.extend({
  hora: z.string({ error: 'Elige la hora de retiro' }).regex(HORA, { error: 'Elige la hora de retiro' }),
  nota: z
    .string()
    .trim()
    .max(120, { error: 'La nota puede tener hasta 120 caracteres' })
    .optional()
    .transform((t) => (t ? t : undefined)),
});
export type CrearReservaEntrada = z.infer<typeof CrearReservaSchema>;

export const MotivoReservaSchema = z.object({
  motivo: z
    .string({ error: 'Escribe el motivo' })
    .trim()
    .min(5, { error: 'El motivo debe tener entre 5 y 200 caracteres' })
    .max(200, { error: 'El motivo debe tener entre 5 y 200 caracteres' }),
});

// ─── Fechas y horas (hora de La Paz, UTC−4 todo el año) ───

/** Instante de "fecha HH:MM" en La Paz. */
export function instanteLaPaz(fecha: string, hora: string): Date {
  const [a, m, d] = fecha.split('-').map(Number) as [number, number, number];
  const [h, mi] = hora.split(':').map(Number) as [number, number];
  return new Date(Date.UTC(a, m - 1, d, h + 4, mi));
}

export function sumarDias(fecha: string, dias: number): string {
  const [a, m, d] = fecha.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** 1 = lunes … 7 = domingo. */
export function diaSemanaDeFecha(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number) as [number, number, number];
  const x = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return x === 0 ? 7 : x;
}

const aMinutos = (hora: string) => {
  const [h, m] = hora.split(':').map(Number) as [number, number];
  return h * 60 + m;
};
const aHora = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export interface DiaReservable {
  fecha: string;
  etiqueta: string;
  abierto: boolean;
  abre: string;
  cierra: string;
  /** Horas de retiro posibles, cada 30 minutos (vacío si cerrado o ya no da el tiempo). */
  horas: string[];
}

/** Días que se pueden elegir (P1) con sus horas de retiro (P7: dentro del horario de atención). */
export function diasReservables(ahora: Date, horario: DiaHorario[], diasMaximos: number, anticipacionMin: number): DiaReservable[] {
  const hoy = fechaNegocio(ahora);
  const dias: DiaReservable[] = [];
  for (let i = 0; i <= diasMaximos; i++) {
    const fecha = sumarDias(hoy, i);
    const h = horario.find((x) => x.dia === diaSemanaDeFecha(fecha));
    const abierto = !!h?.abierto;
    const etiqueta = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : `${NOMBRES_DIAS[diaSemanaDeFecha(fecha) - 1]} ${Number(fecha.slice(8))}`;
    const horas: string[] = [];
    if (abierto && h) {
      const minimo = ahora.getTime() + anticipacionMin * 60_000;
      for (let t = Math.ceil(aMinutos(h.abre) / 30) * 30; t < aMinutos(h.cierra); t += 30) {
        if (instanteLaPaz(fecha, aHora(t)).getTime() >= minimo) horas.push(aHora(t));
      }
    }
    dias.push({ fecha, etiqueta, abierto, abre: h?.abre ?? '', cierra: h?.cierra ?? '', horas });
  }
  return dias;
}

/** null si la hora sirve; si no, el mensaje de error (P1, P7). */
export function validarRetiro(
  ahora: Date,
  fecha: string,
  hora: string,
  horario: DiaHorario[],
  diasMaximos: number,
  anticipacionMin: number,
): { status: 400 | 409; mensaje: string } | null {
  const hoy = fechaNegocio(ahora);
  const ultima = sumarDias(hoy, diasMaximos);
  if (fecha < hoy || fecha > ultima) {
    return { status: 400, mensaje: diasMaximos === 0 ? 'Solo puedes reservar para hoy' : diasMaximos === 1 ? 'Solo puedes reservar para hoy o mañana' : `Solo puedes reservar hasta ${diasMaximos} días adelante` };
  }
  const h = horario.find((x) => x.dia === diaSemanaDeFecha(fecha));
  if (!h?.abierto) return { status: 409, mensaje: 'Ese día estamos cerrados' };
  const t = aMinutos(hora);
  if (t < aMinutos(h.abre) || t >= aMinutos(h.cierra)) return { status: 400, mensaje: `Elige una hora dentro del horario de atención (${h.abre}–${h.cierra})` };
  if (instanteLaPaz(fecha, hora).getTime() < ahora.getTime() + anticipacionMin * 60_000) {
    return { status: 400, mensaje: `Reserva con al menos ${anticipacionMin} minutos de anticipación` };
  }
  return null;
}

// ─── Estimado y disponibilidad ───

export interface LineaEstimada {
  tipoPanId: number;
  cantidad: number;
  panesEntregados: number;
  precioCentavos: number;
  montoEstimadoCentavos: number;
}

/** Panes con yapa y monto estimado por línea, con el cálculo de venta de /shared (P3). */
export function estimarReserva(
  lineas: { tipoPanId: number; cantidad: number }[],
  tipos: Map<number, TipoPanCalculo>,
): { lineas: LineaEstimada[]; totalEstimadoCentavos: number; totalPanesEntregados: number } {
  const r = lineas.map((l) => {
    const tipo = tipos.get(l.tipoPanId);
    if (!tipo) throw new Error('Tipo de pan no disponible');
    const c = calcularLinea(tipo, 'CANTIDAD', l.cantidad);
    return { tipoPanId: l.tipoPanId, cantidad: l.cantidad, panesEntregados: c.panesEntregados, precioCentavos: tipo.precioCentavos, montoEstimadoCentavos: c.montoCentavos };
  });
  return {
    lineas: r,
    totalEstimadoCentavos: r.reduce((s, l) => s + l.montoEstimadoCentavos, 0),
    totalPanesEntregados: r.reduce((s, l) => s + l.panesEntregados, 0),
  };
}

/** Hoy: lo que queda (carros − ventas) − reservas activas. Futuro: cupo − reservas activas. */
export function disponibleParaReservar(base: number, activas: number): number {
  return base - activas;
}

/** Estado que ve el cliente: una activa con el límite pasado ya está vencida aunque la tarea no haya corrido. */
export function estadoVisible(estado: EstadoReserva, limiteEn: Date | string, ahora: Date): EstadoReserva {
  return ESTADOS_ACTIVOS.includes(estado) && new Date(limiteEn).getTime() < ahora.getTime() ? 'VENCIDA' : estado;
}

// ─── Respuestas de la API ───

export interface LineaReservaApi {
  tipoPanId: number;
  nombre: string;
  cantidad: number;
  /** SPEC-012 R3: lo que pidió el cliente si la cajera lo redujo; null si no cambió. */
  cantidadPedida: number | null;
  panesEntregados: number;
  montoEstimadoCentavos: number;
}

export interface ReservaApi {
  id: number;
  fechaRetiro: string;
  hora: string;
  retiroEn: string;
  limiteEn: string;
  estado: EstadoReserva;
  montoEstimadoCentavos: number;
  nota: string | null;
  motivo: string | null;
  creadaEn: string;
  confirmadaEn: string | null;
  /** SPEC-012: "HH:MM" si se confirmó para la siguiente tanda; null = listo ahora. */
  listoA: string | null;
  notaCajera: string | null;
  confirmadaConCambios: boolean;
  lineas: LineaReservaApi[];
  /** Solo para el cliente: si todavía puede cancelarla (P4). */
  puedeCancelar?: boolean;
  /** Solo en vistas del personal. */
  cliente?: { id: number; nombre: string; celular: string | null };
  /** Solo en la caja: estimado con el precio VIGENTE (SPEC-012 §5). */
  estimadoVigenteCentavos?: number;
  /** Solo en la caja: quién la atendió (confirmó o cerró). */
  atendidaPor?: string | null;
}

// ─── Mostrador (SPEC-012) ───

const HORA_LISTO = /^([01]\d|2[0-3]):[0-5]\d$/;

export const ConfirmarReservaSchema = z.object({
  listoA: z.string().regex(HORA_LISTO, { error: 'Escribe la hora como HH:MM' }).optional(),
  lineas: z
    .array(
      z.object({
        tipoPanId: z.number().int().positive(),
        cantidad: z.number({ error: 'La cantidad debe ser un número entero mayor que cero' }).int({ error: 'La cantidad debe ser un número entero mayor que cero' }).positive({ error: 'La cantidad debe ser un número entero mayor que cero' }),
      }),
    )
    .min(1)
    .optional(),
  nota: z
    .string()
    .trim()
    .max(120, { error: 'La nota puede tener hasta 120 caracteres' })
    .optional()
    .transform((t) => (t ? t : undefined)),
});
export type ConfirmarReservaEntrada = z.infer<typeof ConfirmarReservaSchema>;

export const RechazarReservaSchema = z.object({
  motivo: z.string({ error: 'Escribe el motivo del rechazo' }).trim().min(3, { error: 'Escribe el motivo del rechazo' }).max(200, { error: 'El motivo puede tener hasta 200 caracteres' }),
});

/** Faltante de E9: lo que queda no cubre lo confirmado de hoy. */
export interface FaltanteApi {
  tipoPanId: number;
  nombre: string;
  faltan: number;
}

/** GET /api/caja/reservas/resumen (consulta liviana cada 15 s). */
export interface ResumenReservasCajaApi {
  pendientes: number;
  ultima: { id: number; creadaEn: string; cliente: string; resumen: string; hora: string } | null;
  /** creadaEn de la pendiente más antigua de hoy (para el recordatorio). */
  pendienteMasAntigua: string | null;
  recordatorioMin: number;
  faltantes: FaltanteApi[];
}

/** GET /api/caja/reservas */
export interface ListaReservasCajaApi {
  reservas: ReservaApi[];
  manana: number;
  disponible: { tipoPanId: number; nombre: string; queda: number; confirmado: number }[];
}

/** "Faltan 45 panes normal para cubrir las reservas confirmadas de hoy" (E9). */
export function textoFaltante(f: FaltanteApi): string {
  const tipo = f.nombre.replace(/^pan\s+/i, '').toLowerCase();
  return `Faltan ${f.faltan} ${f.faltan === 1 ? 'pan' : 'panes'} ${tipo} para cubrir las reservas confirmadas de hoy`;
}

export interface OpcionesReservaApi {
  activas: boolean;
  vinculado: boolean;
  maxPanes: number;
  dias: DiaReservable[];
  tipos: { id: number; nombre: string; precioCentavos: number; vendajePorcentaje: number; umbralVendajeCentavos: number; disponibleAprox: number | null }[];
}

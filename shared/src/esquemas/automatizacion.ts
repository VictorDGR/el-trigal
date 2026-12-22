import { z } from 'zod';

/** SPEC-013: automatización con Make.com (outbox). */

export const TIPOS_ENVIO = ['TURNO_CERRADO', 'DESCUADRE', 'AUDITORIA', 'CIERRE_DIA', 'RESUMEN_PARCIAL', 'PRUEBA'] as const;
export type TipoEnvio = (typeof TIPOS_ENVIO)[number];
export const ESTADOS_ENVIO = ['PENDIENTE', 'ENVIADO', 'FALLIDO'] as const;
export type EstadoEnvio = (typeof ESTADOS_ENVIO)[number];

/** M3: 1 envío inicial + 6 reintentos con estas esperas (minutos). Después → FALLIDO. */
export const ESPERAS_REINTENTO_MIN = [1, 5, 15, 60, 180, 360] as const;

/**
 * Qué pasa después de un envío fallido número `intentos` (contando el inicial).
 * Devuelve los minutos de espera para el siguiente, o null si ya no se reintenta (FALLIDO).
 */
export function esperaTrasFallo(intentos: number): number | null {
  return intentos >= 1 && intentos <= ESPERAS_REINTENTO_MIN.length ? ESPERAS_REINTENTO_MIN[intentos - 1]! : null;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export const ConfiguracionAutomatizacionSchema = z.object({
  umbralDescuadreCentavos: z
    .number({ error: 'El umbral debe ser mayor a 0' })
    .int({ error: 'El umbral debe ser mayor a 0' })
    .positive({ error: 'El umbral debe ser mayor a 0' })
    .max(100_000_00, { error: 'El umbral es demasiado alto' }),
  horaCierre: z.string().regex(HORA, { error: 'Hora inválida (usa HH:MM)' }),
  cierreAutomaticoActivo: z.boolean(),
  horaCierreForzado: z.string().regex(HORA, { error: 'Hora inválida (usa HH:MM)' }),
  minutosEntreResumenes: z
    .number({ error: 'Los minutos entre resúmenes deben estar entre 5 y 240' })
    .int({ error: 'Los minutos entre resúmenes deben estar entre 5 y 240' })
    .min(5, { error: 'Los minutos entre resúmenes deben estar entre 5 y 240' })
    .max(240, { error: 'Los minutos entre resúmenes deben estar entre 5 y 240' }),
  // SPEC-014 C9
  maxResumenesParcialesPorDia: z
    .number({ error: 'El máximo de resúmenes por día debe estar entre 0 y 10' })
    .int({ error: 'El máximo de resúmenes por día debe estar entre 0 y 10' })
    .min(0, { error: 'El máximo de resúmenes por día debe estar entre 0 y 10' })
    .max(10, { error: 'El máximo de resúmenes por día debe estar entre 0 y 10' }),
}).refine((c) => c.horaCierre < c.horaCierreForzado, { error: 'El cierre forzado debe ser después de la hora de cierre', path: ['horaCierreForzado'] });
export type ConfiguracionAutomatizacion = z.infer<typeof ConfiguracionAutomatizacionSchema>;

export const CONFIG_AUTOMATIZACION_POR_DEFECTO: ConfiguracionAutomatizacion = {
  umbralDescuadreCentavos: 500,
  horaCierre: '20:00',
  cierreAutomaticoActivo: true,
  horaCierreForzado: '23:30',
  minutosEntreResumenes: 15,
  maxResumenesParcialesPorDia: 2,
};

/** SPEC-014 C9: créditos de Make estimados por envío, según su tipo (y si manda correo). */
export const CREDITOS_PLAN_GRATIS = 1000;
export const UMBRAL_ALERTA_CREDITOS = 0.8;
const AUDITORIAS_CON_CORREO = ['PRECIO_CAMBIADO', 'ANULACION_APROBADA', 'CIERRE_FORZADO', 'ANALISIS_REQUIERE_REVISION', 'DIA_REABIERTO', 'VENTAS_TRAS_CIERRE'];
export function creditosEstimados(tipo: TipoEnvio, subtipo: string | null): number {
  switch (tipo) {
    case 'TURNO_CERRADO':
      return 5;
    case 'DESCUADRE':
      return 6;
    case 'AUDITORIA':
      return subtipo && AUDITORIAS_CON_CORREO.includes(subtipo) ? 6 : 5;
    case 'PRUEBA':
      return 4;
    case 'CIERRE_DIA':
      return 12; // webhook, data store ×2, Gemini, respuesta, JSON, Sheets, Docs, PDF, Word, Gmail
    case 'RESUMEN_PARCIAL':
      return 11; // igual que el cierre, sin la fila de Sheets
  }
}

export interface EnvioApi {
  id: number;
  tipo: TipoEnvio;
  subtipo: string | null;
  claveIdempotencia: string;
  estado: EstadoEnvio;
  intentos: number;
  siguienteIntento: string;
  ultimoError: string | null;
  codigoRespuesta: number | null;
  creadoEn: string;
  enviadoEn: string | null;
  payload: unknown;
}

/** GET /api/admin/envios */
export interface ListaEnviosApi {
  envios: EnvioApi[];
  configurado: boolean;
  /** M5: envíos hechos este mes (para no pasarse del plan gratuito de Make). */
  enviadosEsteMes: number;
  /** SPEC-014 C9: créditos de Make estimados este mes y si ya pasó el 80 % del plan gratuito. */
  creditosEstimadosMes: number;
  alertaCreditos: boolean;
  fallidos: number;
}

/** POST /api/admin/envios/prueba */
export interface ResultadoPruebaApi {
  ok: boolean;
  codigoRespuesta: number | null;
  mensaje: string;
}

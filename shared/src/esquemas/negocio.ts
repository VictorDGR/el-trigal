import { z } from 'zod';
import { formatearBs } from '../dinero';
import { fechaNegocio } from '../fecha-negocio';
import { normalizarCelular } from './portal';

/** SPEC-010: portada pública y "Página del negocio". */

export interface DiaHorario {
  /** 1 = lunes … 7 = domingo */
  dia: number;
  abierto: boolean;
  /** "HH:MM" en hora de La Paz */
  abre: string;
  cierra: string;
}

export const NOMBRES_DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const;

/** Valores iniciales (P4, P6). El seed los guarda; los endpoints públicos los usan si falta la fila. */
export const NEGOCIO_POR_DEFECTO = {
  heroTitulo: 'Pan calientito, recién salido del horno',
  heroDestacado: 'calientito',
  heroSubtitulo: 'Pan normal y de hamburguesa, hecho cada mañana en Potosí. Resérvalo desde tu celular y recógelo calientito.',
  historia:
    'En El Trigal horneamos cada mañana el pan de todos los días para las tiendas y familias de Potosí. Masa fresca, horno caliente y el mismo cariño de siempre.',
  direccion: null as string | null,
  enlaceMaps: null as string | null,
  whatsapp: null as string | null,
  franja: ['Recién horneado', '15 % de yapa en pan normal', 'Reserva desde tu celular', 'Pan para hamburguesa', 'Hecho en Potosí'],
  horario: [1, 2, 3, 4, 5, 6, 7].map(
    (dia): DiaHorario => ({ dia, abierto: true, abre: '06:00', cierra: dia === 7 ? '12:00' : '20:00' }),
  ),
};

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

const DiaHorarioSchema = z.object({
  dia: z.number().int().min(1).max(7),
  abierto: z.boolean(),
  abre: z.string().regex(HORA, { error: 'Escribe la hora como HH:MM' }),
  cierra: z.string().regex(HORA, { error: 'Escribe la hora como HH:MM' }),
});

export const HorarioSchema = z
  .array(DiaHorarioSchema)
  .length(7, { error: 'El horario debe tener los 7 días' })
  .superRefine((dias, ctx) => {
    const vistos = new Set(dias.map((d) => d.dia));
    if (vistos.size !== 7) ctx.addIssue({ code: 'custom', message: 'El horario debe tener los 7 días' });
    for (const d of dias) {
      if (d.abierto && d.abre >= d.cierra) {
        ctx.addIssue({ code: 'custom', message: `El horario del ${NOMBRES_DIAS[d.dia - 1]!.toLowerCase()}: la hora de apertura debe ser antes del cierre` });
      }
    }
  })
  .transform((dias) => [...dias].sort((a, b) => a.dia - b.dia));

const MAPS = /^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|www\.google\.com\/maps)/;

const textoOpcional = (max: number, mensaje: string) =>
  z
    .string()
    .trim()
    .max(max, { error: mensaje })
    .nullable()
    .optional()
    .transform((t) => (t ? t : null));

export const ConfiguracionNegocioSchema = z
  .object({
    heroTitulo: z.string().trim().min(10, { error: 'El título debe tener entre 10 y 80 caracteres' }).max(80, { error: 'El título debe tener entre 10 y 80 caracteres' }),
    heroDestacado: z.string().trim().min(1, { error: 'Escribe la palabra destacada' }).max(40, { error: 'La palabra destacada puede tener hasta 40 caracteres' }),
    heroSubtitulo: z.string().trim().min(10, { error: 'El subtítulo debe tener entre 10 y 160 caracteres' }).max(160, { error: 'El subtítulo debe tener entre 10 y 160 caracteres' }),
    historia: z.string().trim().max(1200, { error: 'La historia puede tener hasta 1200 caracteres' }),
    direccion: textoOpcional(150, 'La dirección puede tener hasta 150 caracteres'),
    enlaceMaps: textoOpcional(300, 'El enlace es demasiado largo').refine((t) => t === null || MAPS.test(t), { error: 'El enlace de Maps debe ser de Google Maps' }),
    whatsapp: textoOpcional(30, 'El WhatsApp debe ser un celular de Bolivia (8 dígitos, empieza con 6 o 7)').transform((t, ctx) => {
      if (t === null) return null;
      const n = normalizarCelular(t);
      if (!n) {
        ctx.addIssue({ code: 'custom', message: 'El WhatsApp debe ser un celular de Bolivia (8 dígitos, empieza con 6 o 7)' });
        return z.NEVER;
      }
      return `591${n}`;
    }),
    franja: z
      .array(z.string().trim().min(3, { error: 'Cada frase de la franja debe tener entre 3 y 40 caracteres' }).max(40, { error: 'Cada frase de la franja debe tener entre 3 y 40 caracteres' }))
      .min(2, { error: 'La franja debe tener entre 2 y 8 frases' })
      .max(8, { error: 'La franja debe tener entre 2 y 8 frases' }),
    horario: HorarioSchema,
  })
  .refine((d) => d.heroTitulo.toLowerCase().includes(d.heroDestacado.toLowerCase()), {
    error: 'La palabra destacada debe estar dentro del título',
    path: ['heroDestacado'],
  });
export type ConfiguracionNegocioEntrada = z.infer<typeof ConfiguracionNegocioSchema>;

export interface FotoNegocioApi {
  id: number;
  categoria: 'PAN' | 'LOCAL';
  tipoPanId: number | null;
  ancho: number;
  alto: number;
  textoAlternativo: string;
  url: string;
}

/** GET /api/publico/negocio */
export interface NegocioPublicoApi {
  heroTitulo: string;
  heroDestacado: string;
  heroSubtitulo: string;
  historia: string;
  direccion: string | null;
  enlaceMaps: string | null;
  whatsapp: string | null;
  franja: string[];
  horario: DiaHorario[];
  fotos: FotoNegocioApi[];
}

export interface PanPublicoApi {
  id: number;
  nombre: string;
  precioCentavos: number;
  vendajePorcentaje: number;
  umbralVendajeCentavos: number;
  /** Redondeado hacia abajo a decenas; null = "Consultar en mostrador". */
  disponibleAprox: number | null;
}

/** GET /api/publico/pan */
export interface PanesPublicosApi {
  actualizadoEn: string;
  tipos: PanPublicoApi[];
}

/** Disponible para el portal (SPEC-010 §4): hacia abajo a decenas; ≤ 0 → null. */
export function redondearDisponible(queda: number): number | null {
  const aprox = Math.floor(queda / 10) * 10;
  return aprox >= 10 ? aprox : null;
}

export function textoDisponible(aprox: number | null): string {
  return aprox === null ? 'Consultar en mostrador' : `~${aprox} u.`;
}

/** 1000 → "Bs 10"; 1050 → "Bs 10,50". */
export function formatearBsCorto(centavos: number): string {
  return centavos % 100 === 0 ? formatearBs(centavos).replace(/,00$/, '') : formatearBs(centavos);
}

/** "+15 % de yapa desde Bs 10", "+15 % de yapa" o "Sin vendaje". */
export function etiquetaVendaje(porcentaje: number, umbralCentavos: number): string {
  if (porcentaje <= 0) return 'Sin vendaje';
  return umbralCentavos > 0 ? `+${porcentaje} % de yapa desde ${formatearBsCorto(umbralCentavos)}` : `+${porcentaje} % de yapa`;
}

/** Día de la semana (1 = lunes … 7 = domingo) en hora de La Paz. */
export function diaSemanaNegocio(instante: Date = new Date()): number {
  const [a, m, d] = fechaNegocio(instante).split('-').map(Number) as [number, number, number];
  const domingoCero = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return domingoCero === 0 ? 7 : domingoCero;
}

/** "Hoy: 06:00–20:00" o "Hoy cerrado". */
export function textoHorarioHoy(horario: DiaHorario[], instante: Date = new Date()): string {
  const hoy = horario.find((h) => h.dia === diaSemanaNegocio(instante));
  return hoy?.abierto ? `Hoy: ${hoy.abre}–${hoy.cierra}` : 'Hoy cerrado';
}

const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

/** Agrupa días seguidos con el mismo horario: ["Lun–Sáb 06:00–20:00", "Dom 06:00–12:00"]. */
export function resumirHorario(horario: DiaHorario[]): string[] {
  const dias = [...horario].sort((a, b) => a.dia - b.dia);
  const clave = (d: DiaHorario) => (d.abierto ? `${d.abre}–${d.cierra}` : 'cerrado');
  const grupos: { desde: number; hasta: number; texto: string }[] = [];
  for (const d of dias) {
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.texto === clave(d) && ultimo.hasta === d.dia - 1) ultimo.hasta = d.dia;
    else grupos.push({ desde: d.dia, hasta: d.dia, texto: clave(d) });
  }
  return grupos.map((g) => {
    const nombre = g.desde === g.hasta ? DIAS_CORTOS[g.desde - 1] : `${DIAS_CORTOS[g.desde - 1]}–${DIAS_CORTOS[g.hasta - 1]}`;
    return `${nombre} ${g.texto}`;
  });
}

/** "59173891331" → "+591 7389 1331". */
export function formatearWhatsApp(numero: string): string {
  const m = /^591(\d{4})(\d{4})$/.exec(numero);
  return m ? `+591 ${m[1]} ${m[2]}` : numero;
}

const formatoHora = new Intl.DateTimeFormat('es-BO', { timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit', hour12: false });

/** "10:42" en hora de La Paz. */
export function formatearHora(instante: Date | string): string {
  return formatoHora.format(typeof instante === 'string' ? new Date(instante) : instante);
}

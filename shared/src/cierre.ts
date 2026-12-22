import { z } from 'zod';
import { formatearBs } from './dinero';

/**
 * SPEC-014: cifras del cierre y validación del análisis de la IA (E5).
 * Todo número lo calcula el sistema; la IA solo puede citar los valores de `cifras`.
 */

function separarMiles(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 1150 → "1.150" */
export function formatearEntero(n: number): string {
  return (n < 0 ? '-' : '') + separarMiles(Math.abs(Math.trunc(n)));
}

/** 18 → "+18 %"; -5 → "-5 %"; 0 → "0 %" */
export function formatearPorcentaje(p: number): string {
  return `${p > 0 ? '+' : ''}${p} %`;
}

/** Variación porcentual entera (redondeada) de `actual` contra `base`; null si la base es 0. */
export function variacionPct(actual: number, base: number): number | null {
  if (base === 0) return null;
  return Math.round(((actual - base) * 100) / base);
}

/** Porcentaje entero de `parte` sobre `total` (0 si el total es 0). */
export function porcentaje(parte: number, total: number): number {
  return total === 0 ? 0 : Math.round((parte * 100) / total);
}

/** "Pan normal" → "normal"; "Pan de hamburguesa" → "de_hamburguesa" (para claves de cifras). */
export function slugTipo(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^pan\s+/, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

export { formatearBs as formatearBsCifra };

// ─── Formato obligatorio del análisis (§6) ───

export const AnalisisIASchema = z.object({
  resumen_ejecutivo: z.string().min(1).max(2000),
  hechos: z.array(z.object({ clave: z.string().min(1), texto: z.string().min(1).max(500) })).max(40),
  analisis: z.array(z.string().min(1).max(1000)).max(30),
  decisiones_sugeridas: z
    .array(
      z.object({
        accion: z.string().min(1).max(500),
        justificacion: z.string().min(1).max(1000),
        claves_usadas: z.array(z.string().min(1)).max(20),
        confianza: z.enum(['alta', 'media', 'baja']),
      }),
    )
    .max(20),
  riesgos_o_alertas: z.array(z.string().min(1).max(1000)).max(20),
});
export type AnalisisIA = z.infer<typeof AnalisisIASchema>;

/** Intenta leer el análisis: acepta el objeto o un texto JSON (con o sin ```json). */
export function leerAnalisis(entrada: unknown): AnalisisIA | null {
  let valor = entrada;
  if (typeof valor === 'string') {
    const limpio = valor.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    try {
      valor = JSON.parse(limpio);
    } catch {
      return null;
    }
  }
  if (valor && typeof valor === 'object' && 'analisis' in (valor as object) && !('resumen_ejecutivo' in (valor as object))) {
    valor = (valor as { analisis: unknown }).analisis; // envuelto como { analisis: {...} }
    if (typeof valor === 'string') return leerAnalisis(valor);
  }
  const r = AnalisisIASchema.safeParse(valor);
  return r.success ? r.data : null;
}

// ─── Validación de cifras (§7) ───

export interface Discrepancia {
  donde: string;
  valor: string;
  motivo: string;
}

/** Valores numéricos posibles de un número escrito ("1.150" puede ser 1150 o 1,15; "523,40" es 523,4). */
function candidatos(token: string): number[] {
  const t = token.replace(/\s/g, '');
  const conComa = t.includes(',');
  const conPunto = t.includes('.');
  const aNum = (s: string) => Number(s);
  if (conComa && conPunto) {
    return t.lastIndexOf(',') > t.lastIndexOf('.') ? [aNum(t.replace(/\./g, '').replace(',', '.'))] : [aNum(t.replace(/,/g, ''))];
  }
  if (conComa) return /^\d{1,3}(,\d{3})+$/.test(t) ? [aNum(t.replace(/,/g, '')), aNum(t.replace(',', '.'))] : [aNum(t.replace(',', '.'))];
  if (conPunto) return /^\d{1,3}(\.\d{3})+$/.test(t) ? [aNum(t.replace(/\./g, '')), aNum(t)] : [aNum(t)];
  return [aNum(t)];
}

const redondo = (n: number) => Math.round(Math.abs(n) * 100) / 100;

/** Números citados en un texto, sin fechas, horas, años ni números de 1 dígito (§7.3). */
export function numerosDelTexto(texto: string): { token: string; valores: number[] }[] {
  const sinCalendario = texto
    .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}\b/g, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b(19|20)\d{2}\b/g, ' ')
    .replace(/(Cajero|Cliente|Turno|Venta)\s*#\s*\d+/gi, ' ');
  const res: { token: string; valores: number[] }[] = [];
  for (const m of sinCalendario.matchAll(/\d[\d.,]*\d|\d/g)) {
    const token = m[0];
    const valores = candidatos(token).filter((v) => Number.isFinite(v));
    if (valores.length === 0) continue;
    if (valores.every((v) => Number.isInteger(v) && Math.abs(v) < 10)) continue; // 1 dígito
    res.push({ token, valores });
  }
  return res;
}

/**
 * §7: formato ya validado → claves existentes y números citados presentes en `cifras`.
 * Devuelve las discrepancias (vacío = VALIDADO).
 */
export function validarAnalisis(analisis: AnalisisIA, cifras: Record<string, string>): Discrepancia[] {
  const discrepancias: Discrepancia[] = [];
  const permitidos = new Set<number>();
  for (const v of Object.values(cifras)) for (const n of numerosDelTexto(v)) for (const c of n.valores) permitidos.add(redondo(c));
  const revisarClave = (clave: string, donde: string) => {
    if (!(clave in cifras)) discrepancias.push({ donde, valor: clave, motivo: 'La clave no existe en las cifras' });
  };
  const revisarTexto = (texto: string, donde: string) => {
    for (const n of numerosDelTexto(texto)) {
      if (!n.valores.some((v) => permitidos.has(redondo(v)))) discrepancias.push({ donde, valor: n.token, motivo: 'El número no está en las cifras del sistema' });
    }
  };
  revisarTexto(analisis.resumen_ejecutivo, 'resumen_ejecutivo');
  analisis.hechos.forEach((h, i) => {
    revisarClave(h.clave, `hechos[${i}].clave`);
    revisarTexto(h.texto, `hechos[${i}]`);
  });
  analisis.analisis.forEach((t, i) => revisarTexto(t, `analisis[${i}]`));
  analisis.decisiones_sugeridas.forEach((d, i) => {
    d.claves_usadas.forEach((c, j) => revisarClave(c, `decisiones_sugeridas[${i}].claves_usadas[${j}]`));
    revisarTexto(d.accion, `decisiones_sugeridas[${i}].accion`);
    revisarTexto(d.justificacion, `decisiones_sugeridas[${i}].justificacion`);
  });
  analisis.riesgos_o_alertas.forEach((t, i) => revisarTexto(t, `riesgos_o_alertas[${i}]`));
  return discrepancias;
}

// ─── API ───

export type EstadoAnalisisApi = 'PENDIENTE' | 'VALIDADO' | 'REQUIERE_REVISION' | 'NO_RECIBIDO';

export interface AnalisisApi {
  estado: EstadoAnalisisApi;
  contenido: AnalisisIA | null;
  discrepancias: Discrepancia[];
  reintentos: number;
  recibidoEn: string | null;
}

export interface CierreApi {
  id: number;
  fecha: string;
  version: number;
  estado: 'VIGENTE' | 'REABIERTO';
  forzado: boolean;
  creadoEn: string;
  creadoPor: string | null;
  reabiertoEn: string | null;
  motivoReapertura: string | null;
  consolidado: Record<string, unknown> & { cifras: Record<string, string> };
  analisis: AnalisisApi | null;
  envio: { estado: string; ultimoError: string | null } | null;
}

export interface ResumenParcialApi {
  id: number;
  fecha: string;
  hasta: string;
  creadoEn: string;
  envio: { estado: string; ultimoError: string | null };
  analisis: AnalisisApi | null;
  cifras: Record<string, string>;
}

/** GET /api/cierres (lista) */
export interface FilaCierreApi {
  fecha: string;
  version: number;
  estado: 'VIGENTE' | 'REABIERTO';
  forzado: boolean;
  totalBs: string;
  estadoAnalisis: EstadoAnalisisApi | null;
}

export const ReabrirDiaSchema = z.object({
  motivo: z.string({ error: 'Escribe el motivo para reabrir el día' }).trim().min(5, { error: 'Escribe el motivo para reabrir el día' }).max(300, { error: 'El motivo puede tener hasta 300 caracteres' }),
});

export const CerrarDiaSchema = z.object({
  fecha: z.string({ error: 'Fecha inválida' }).regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Fecha inválida' }),
  forzar: z.boolean().optional().default(false),
});

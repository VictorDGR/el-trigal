export const ZONA_HORARIA_NEGOCIO = 'America/La_Paz';

const formato = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_HORARIA_NEGOCIO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Devuelve la fecha calendario `YYYY-MM-DD` en America/La_Paz (Constitución §4.4). */
export function fechaNegocio(date: Date = new Date()): string {
  const partes = formato.formatToParts(date);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}

/** Bolivia está en UTC−4 todo el año (sin horario de verano). */
const DESFASE_LA_PAZ_HORAS = 4;
const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

export function esFechaValida(fecha: string): boolean {
  const m = RE_FECHA.exec(fecha);
  if (!m) return false;
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(Date.UTC(a, mes - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === mes - 1 && f.getUTCDate() === d;
}

/** Instante en que empieza el día `YYYY-MM-DD` en America/La_Paz (00:00 La Paz = 04:00 UTC). */
export function inicioDelDiaNegocio(fecha: string): Date {
  const m = RE_FECHA.exec(fecha);
  if (!m || !esFechaValida(fecha)) throw new Error(`Fecha inválida: ${fecha}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), DESFASE_LA_PAZ_HORAS));
}

/** Instante en que empieza el día siguiente (límite exclusivo de un rango "hasta" inclusive). */
export function inicioDelDiaSiguienteNegocio(fecha: string): Date {
  return new Date(inicioDelDiaNegocio(fecha).getTime() + 24 * 3600 * 1000);
}

const formatoFechaHora = new Intl.DateTimeFormat('es-BO', {
  timeZone: ZONA_HORARIA_NEGOCIO,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** "19/12/2026 08:05" en hora de La Paz. */
export function formatearFechaHora(fecha: Date | string): string {
  return formatoFechaHora.format(typeof fecha === 'string' ? new Date(fecha) : fecha).replace(',', '');
}

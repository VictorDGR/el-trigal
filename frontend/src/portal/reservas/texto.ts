import { fechaNegocio, sumarDias, type EstadoReserva } from '@el-trigal/shared';

/** "115 panes (100 + 15 de yapa)" o "50 panes". */
export function textoEntrega(cantidad: number, entregados: number): string {
  const yapa = entregados - cantidad;
  const panes = (n: number) => `${n} ${n === 1 ? 'pan' : 'panes'}`;
  return yapa > 0 ? `${panes(entregados)} (${cantidad} + ${yapa} de yapa)` : panes(entregados);
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** "Hoy", "Mañana" o "jue 24/12". */
export function etiquetaFecha(fecha: string, ahora: Date = new Date()): string {
  const hoy = fechaNegocio(ahora);
  if (fecha === hoy) return 'Hoy';
  if (fecha === sumarDias(hoy, 1)) return 'Mañana';
  const [a, m, d] = fecha.split('-').map(Number) as [number, number, number];
  return `${DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

export const ESTADO_VISUAL: Record<EstadoReserva, { tono: 'aviso' | 'exito' | 'peligro' | 'neutro'; texto: string }> = {
  PENDIENTE: { tono: 'aviso', texto: 'Esperando confirmación' },
  CONFIRMADA: { tono: 'exito', texto: '¡Lista!' },
  ENTREGADA: { tono: 'exito', texto: 'Entregada' },
  RECHAZADA: { tono: 'peligro', texto: 'Rechazada' },
  CANCELADA: { tono: 'neutro', texto: 'Cancelada' },
  VENCIDA: { tono: 'neutro', texto: 'Vencida' },
};

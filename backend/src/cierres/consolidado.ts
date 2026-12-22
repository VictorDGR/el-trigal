import type { Prisma } from '@prisma/client';
import {
  ESTADOS_RESERVA,
  formatearBs,
  formatearEntero,
  formatearHora,
  formatearPorcentaje,
  inicioDelDiaNegocio,
  inicioDelDiaSiguienteNegocio,
  instanteLaPaz,
  porcentaje,
  slugTipo,
  sumarDias,
  variacionPct,
} from '@el-trigal/shared';
import { aliasCajero, aliasCliente, horaLaPazIso } from '../outbox/eventos';

/**
 * Consolidado del día (SPEC-014 §4): TODAS las cifras las calcula el sistema (E5).
 * Una sola función para el cierre y para el resumen parcial (`hasta` = hora de corte).
 * Privacidad (E6): solo "Cliente #ID" y "Cajero #ID"; nada de nombres ni textos libres.
 */
type Lector = Pick<Prisma.TransactionClient, 'tipoPan' | 'carro' | 'venta' | 'turno' | 'cliente' | 'reserva'>;

export interface OpcionesConsolidado {
  version: number;
  tipo: 'CIERRE' | 'PARCIAL';
  /** "HH:MM" para el resumen parcial; undefined = todo el día. */
  hasta?: string;
  forzado: boolean;
  ahora: Date;
}

const aFechaBd = (f: string) => new Date(`${f}T00:00:00.000Z`);
const DIAS_COMPARACION = 7;

interface DatosDia {
  totalCentavos: number;
  ventas: number;
  entregados: Map<number, number>;
  producido: Map<number, number>;
}

/** Ventas válidas y carros de un día, opcionalmente hasta una hora (para comparar "a la misma hora"). */
async function datosDia(db: Lector, fecha: string, hasta?: string): Promise<DatosDia> {
  const corte = hasta ? instanteLaPaz(fecha, hasta) : undefined;
  const [ventas, carros] = await Promise.all([
    db.venta.findMany({
      where: { fechaNegocio: aFechaBd(fecha), estado: 'VALIDA', ...(corte ? { creadaEn: { lte: corte } } : {}) },
      select: { totalCentavos: true, lineas: { select: { tipoPanId: true, panesEntregados: true } } },
    }),
    db.carro.findMany({ where: { fechaNegocio: aFechaBd(fecha), ...(corte ? { registradoEn: { lte: corte } } : {}) }, select: { tipoPanId: true, totalPanes: true } }),
  ]);
  const entregados = new Map<number, number>();
  for (const l of ventas.flatMap((v) => v.lineas)) entregados.set(l.tipoPanId, (entregados.get(l.tipoPanId) ?? 0) + l.panesEntregados);
  const producido = new Map<number, number>();
  for (const c of carros) producido.set(c.tipoPanId, (producido.get(c.tipoPanId) ?? 0) + c.totalPanes);
  return { totalCentavos: ventas.reduce((s, v) => s + v.totalCentavos, 0), ventas: ventas.length, entregados, producido };
}

export async function calcularConsolidado(db: Lector, fecha: string, o: OpcionesConsolidado) {
  const inicio = inicioDelDiaNegocio(fecha);
  const finDia = inicioDelDiaSiguienteNegocio(fecha);
  const corte = o.hasta ? instanteLaPaz(fecha, o.hasta) : undefined;
  const filtroHora = corte ? { creadaEn: { lte: corte } } : {};

  const [tipos, carros, ventas, turnos, clientesNuevos, reservas] = await Promise.all([
    db.tipoPan.findMany({ select: { id: true, nombre: true, activo: true }, orderBy: { id: 'asc' } }),
    db.carro.findMany({ where: { fechaNegocio: aFechaBd(fecha), ...(corte ? { registradoEn: { lte: corte } } : {}) }, select: { tipoPanId: true, totalPanes: true } }),
    db.venta.findMany({
      where: { fechaNegocio: aFechaBd(fecha), ...filtroHora },
      select: { estado: true, totalCentavos: true, metodoPago: true, clienteId: true, lineas: { select: { tipoPanId: true, panesPagados: true, panesVendaje: true, panesEntregados: true, montoCentavos: true } } },
    }),
    db.turno.findMany({ where: { abiertoEn: { gte: inicio, lt: finDia } }, select: { id: true, cajeroId: true, estado: true, diferenciaCentavos: true }, orderBy: { id: 'asc' } }),
    db.cliente.count({ where: { creadoEn: { gte: inicio, lt: corte ?? finDia } } }),
    db.reserva.findMany({ where: { fechaRetiro: aFechaBd(fecha) }, select: { estado: true } }),
  ]);

  const validas = ventas.filter((v) => v.estado === 'VALIDA');
  const anuladas = ventas.filter((v) => v.estado === 'ANULADA');
  const usados = tipos.filter((t) => t.activo || carros.some((c) => c.tipoPanId === t.id) || validas.some((v) => v.lineas.some((l) => l.tipoPanId === t.id)));
  const cifras: Record<string, string> = {};

  // Producción
  const produccion = usados.map((t) => {
    const propios = carros.filter((c) => c.tipoPanId === t.id);
    const panes = propios.reduce((s, c) => s + c.totalPanes, 0);
    const k = slugTipo(t.nombre);
    cifras[`carros_${k}`] = formatearEntero(propios.length);
    cifras[`producidos_${k}`] = formatearEntero(panes);
    return { tipo: t.nombre, carros: propios.length, panes };
  });

  // Ventas por tipo
  const totalCentavos = validas.reduce((s, v) => s + v.totalCentavos, 0);
  const porTipo = usados.map((t) => {
    const lineas = validas.flatMap((v) => v.lineas).filter((l) => l.tipoPanId === t.id);
    const r = {
      tipo: t.nombre,
      panesPagados: lineas.reduce((s, l) => s + l.panesPagados, 0),
      panesVendaje: lineas.reduce((s, l) => s + l.panesVendaje, 0),
      panesEntregados: lineas.reduce((s, l) => s + l.panesEntregados, 0),
      montoCentavos: lineas.reduce((s, l) => s + l.montoCentavos, 0),
    };
    const k = slugTipo(t.nombre);
    cifras[`pagados_${k}`] = formatearEntero(r.panesPagados);
    cifras[`vendaje_${k}`] = formatearEntero(r.panesVendaje);
    cifras[`entregados_${k}`] = formatearEntero(r.panesEntregados);
    cifras[`monto_${k}_bs`] = formatearBs(r.montoCentavos);
    return r;
  });
  const panesEntregados = porTipo.reduce((s, t) => s + t.panesEntregados, 0);
  const conCliente = validas.filter((v) => v.clienteId !== null).length;
  const ticketPromedioCentavos = validas.length ? Math.round(totalCentavos / validas.length) : 0;
  Object.assign(cifras, {
    total_bs: formatearBs(totalCentavos),
    num_ventas: formatearEntero(validas.length),
    panes_entregados: formatearEntero(panesEntregados),
    ticket_promedio_bs: formatearBs(ticketPromedioCentavos),
    ventas_con_cliente: formatearEntero(conCliente),
    ventas_sin_cliente: formatearEntero(validas.length - conCliente),
  });

  // Pagos
  const efectivoCentavos = validas.filter((v) => v.metodoPago === 'EFECTIVO').reduce((s, v) => s + v.totalCentavos, 0);
  const qrCentavos = totalCentavos - efectivoCentavos;
  const pagos = { efectivoCentavos, qrCentavos, efectivoPct: porcentaje(efectivoCentavos, totalCentavos), qrPct: porcentaje(qrCentavos, totalCentavos) };
  Object.assign(cifras, { efectivo_bs: formatearBs(efectivoCentavos), qr_bs: formatearBs(qrCentavos), efectivo_pct: `${pagos.efectivoPct} %`, qr_pct: `${pagos.qrPct} %` });

  // Sobrante
  const sobrante = usados.map((t) => {
    const producidos = produccion.find((p) => p.tipo === t.nombre)?.panes ?? 0;
    const entregados = porTipo.find((p) => p.tipo === t.nombre)?.panesEntregados ?? 0;
    const panes = producidos - entregados;
    cifras[`sobrante_${slugTipo(t.nombre)}`] = formatearEntero(panes);
    return { tipo: t.nombre, panes, negativo: panes < 0 };
  });
  cifras.sobrante_texto = sobrante.map((s) => `${s.tipo}: ${formatearEntero(s.panes)}`).join(' · ') || '0';

  // Anulaciones
  const anulaciones = { cantidad: anuladas.length, montoCentavos: anuladas.reduce((s, v) => s + v.totalCentavos, 0) };
  Object.assign(cifras, { anulaciones_cantidad: formatearEntero(anulaciones.cantidad), anulaciones_bs: formatearBs(anulaciones.montoCentavos) });

  // Turnos (solo alias para la IA, E6)
  const listaTurnos = turnos.map((t) => {
    if (t.diferenciaCentavos !== null) cifras[`diferencia_turno_${t.id}_bs`] = formatearBs(t.diferenciaCentavos);
    return { turno: t.id, cajero: aliasCajero(t.cajeroId), abierto: t.estado === 'ABIERTO', diferenciaCentavos: t.diferenciaCentavos };
  });
  const turnosAbiertos = turnos.filter((t) => t.estado === 'ABIERTO').length;

  // Clientes: top 5 por monto, con recurrencia en 30 días
  const porCliente = new Map<number, { montoCentavos: number; compras: number }>();
  for (const v of validas) {
    if (v.clienteId === null) continue;
    const c = porCliente.get(v.clienteId) ?? { montoCentavos: 0, compras: 0 };
    c.montoCentavos += v.totalCentavos;
    c.compras += 1;
    porCliente.set(v.clienteId, c);
  }
  const top = [...porCliente.entries()].sort((a, b) => b[1].montoCentavos - a[1].montoCentavos || a[0] - b[0]).slice(0, 5);
  const historial = top.length
    ? await db.venta.findMany({
        where: { clienteId: { in: top.map(([id]) => id) }, estado: 'VALIDA', fechaNegocio: { gte: aFechaBd(sumarDias(fecha, -29)), lte: aFechaBd(fecha) } },
        select: { clienteId: true, fechaNegocio: true },
      })
    : [];
  const topClientes = top.map(([id, d], i) => {
    const dias = new Set(historial.filter((h) => h.clienteId === id).map((h) => h.fechaNegocio.toISOString().slice(0, 10))).size;
    const n = i + 1;
    Object.assign(cifras, { [`cliente_${n}`]: aliasCliente(id), [`cliente_${n}_bs`]: formatearBs(d.montoCentavos), [`cliente_${n}_compras`]: formatearEntero(d.compras), [`cliente_${n}_dias_30`]: formatearEntero(dias) });
    return { cliente: aliasCliente(id), montoCentavos: d.montoCentavos, compras: d.compras, diasUltimos30: dias };
  });
  cifras.clientes_nuevos = formatearEntero(clientesNuevos);

  // Reservas
  const porEstado = Object.fromEntries(ESTADOS_RESERVA.map((e) => [e, reservas.filter((r) => r.estado === e).length])) as Record<(typeof ESTADOS_RESERVA)[number], number>;
  const comprometidas = porEstado.CONFIRMADA + porEstado.ENTREGADA + porEstado.VENCIDA;
  const tasaRetiroPct = comprometidas ? porcentaje(porEstado.ENTREGADA, comprometidas) : null;
  for (const [e, n] of Object.entries(porEstado)) cifras[`reservas_${e.toLowerCase()}`] = formatearEntero(n);
  if (tasaRetiroPct !== null) cifras.tasa_retiro_pct = `${tasaRetiroPct} %`;

  // Comparaciones (D4: las calcula el backend). En el parcial, "hasta la misma hora".
  const anteriores = await Promise.all(Array.from({ length: DIAS_COMPARACION }, (_, i) => sumarDias(fecha, -(i + 1))).map((f) => datosDia(db, f, o.hasta)));
  const conDatos = anteriores.filter((d) => d.ventas > 0);
  const promedio = (f: (d: DatosDia) => number) => Math.round(conDatos.reduce((s, d) => s + f(d), 0) / conDatos.length);
  let promedio7d = null as null | { dias: number; totalCentavos: number; variacionPct: number | null; porTipo: { tipo: string; entregados: number; variacionPct: number | null; sobrante: number }[] };
  if (conDatos.length > 0) {
    const totalProm = promedio((d) => d.totalCentavos);
    promedio7d = {
      dias: conDatos.length,
      totalCentavos: totalProm,
      variacionPct: variacionPct(totalCentavos, totalProm),
      porTipo: usados.map((t) => {
        const ent = promedio((d) => d.entregados.get(t.id) ?? 0);
        const sob = promedio((d) => (d.producido.get(t.id) ?? 0) - (d.entregados.get(t.id) ?? 0));
        const actual = porTipo.find((p) => p.tipo === t.nombre)?.panesEntregados ?? 0;
        const k = slugTipo(t.nombre);
        cifras[`promedio_7d_entregados_${k}`] = formatearEntero(ent);
        cifras[`promedio_7d_sobrante_${k}`] = formatearEntero(sob);
        const v = variacionPct(actual, ent);
        if (v !== null) cifras[`var_entregados_${k}_vs_promedio_7d`] = formatearPorcentaje(v);
        return { tipo: t.nombre, entregados: ent, variacionPct: v, sobrante: sob };
      }),
    };
    cifras.promedio_7d_total_bs = formatearBs(totalProm);
    cifras.dias_con_ventas_7d = formatearEntero(conDatos.length);
    if (promedio7d.variacionPct !== null) cifras.var_total_vs_promedio_7d = formatearPorcentaje(promedio7d.variacionPct);
  }
  const semanaPasada = anteriores[DIAS_COMPARACION - 1]!;
  let mismoDiaSemanaAnterior = null as null | { fecha: string; totalCentavos: number; variacionPct: number | null };
  if (semanaPasada.ventas > 0) {
    mismoDiaSemanaAnterior = { fecha: sumarDias(fecha, -7), totalCentavos: semanaPasada.totalCentavos, variacionPct: variacionPct(totalCentavos, semanaPasada.totalCentavos) };
    cifras.semana_anterior_total_bs = formatearBs(semanaPasada.totalCentavos);
    if (mismoDiaSemanaAnterior.variacionPct !== null) cifras.var_total_vs_semana_anterior = formatearPorcentaje(mismoDiaSemanaAnterior.variacionPct);
  }

  const consolidado = {
    meta: {
      fecha,
      version: o.version,
      tipo: o.tipo,
      hasta: o.hasta ?? 'fin del día',
      forzado: o.forzado,
      turnosAbiertos,
      generadoEn: horaLaPazIso(o.ahora),
      generadoA: formatearHora(o.ahora),
    },
    produccion,
    ventas: { porTipo, totalCentavos, numeroVentas: validas.length, conCliente, sinCliente: validas.length - conCliente, ticketPromedioCentavos },
    pagos,
    sobrante,
    anulaciones,
    turnos: listaTurnos,
    clientes: { top: topClientes, nuevosHoy: clientesNuevos },
    reservas: { porEstado, tasaRetiroPct },
    comparaciones: {
      promedio7d,
      mismoDiaSemanaAnterior,
      nota: promedio7d && mismoDiaSemanaAnterior ? null : 'sin historia suficiente',
    },
    cifras,
  };
  return consolidado;
}

export type Consolidado = Awaited<ReturnType<typeof calcularConsolidado>>;

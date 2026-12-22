import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  calcularLinea,
  cupoPorDefecto,
  diasReservables,
  estadoVisible,
  estimarReserva,
  ESTADOS_ACTIVOS,
  fechaNegocio,
  formatearHora,
  instanteLaPaz,
  NEGOCIO_POR_DEFECTO,
  redondearDisponible,
  RESERVAS_POR_DEFECTO,
  sumarDias,
  validarRetiro,
  type ConfiguracionReservas,
  type ConfirmarReservaEntrada,
  type CrearReservaEntrada,
  type DiaHorario,
  type EstadoReserva,
  type EstimarReservaEntrada,
  type FaltanteApi,
  type ListaReservasCajaApi,
  type OpcionesReservaApi,
  type ReservaApi,
  type ResumenReservasCajaApi,
  type TipoPanCalculo,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Reloj } from '../comun/reloj';
import { ErrorValidacion } from '../comun/validar-con.pipe';
import { CarrosService } from '../carros/carros.service';
import { activasPorTipo, aFechaBd, deFechaBd } from './activas';
import { bloquearDiaReservas, registrarHistorial } from './transiciones';

export { CANDADO_RESERVAS } from './transiciones';

export const MENSAJES_RESERVA = {
  sinVinculo: 'Tu cuenta aún no está vinculada a tu ficha de cliente',
  pausadas: 'Las reservas están pausadas por hoy',
  noEncontrada: 'Reserva no encontrada',
  tipoNoDisponible: 'Tipo de pan no disponible',
  noCancelable: 'Esta reserva ya no se puede cancelar',
  noPendiente: 'La reserva ya no está pendiente',
  soloHoy: 'Solo se confirman las reservas de hoy',
  listoTarde: 'La hora de listo no puede ser después de la hora límite de retiro',
  listoPasado: 'La hora de listo ya pasó',
  soloReducir: 'Solo puedes reducir cantidades al confirmar con cambios',
  noVinoAntes: "Solo puedes marcar 'No vino' después de la hora límite",
  noConfirmada: 'La reserva no está confirmada',
} as const;

type Tx = Prisma.TransactionClient;
type Config = ConfiguracionReservas & { horario: DiaHorario[] };
const INCLUIR = {
  lineas: { include: { tipoPan: { select: { nombre: true } } } },
  cliente: { select: { id: true, nombre: true, celular: true } },
  confirmadaPor: { select: { nombre: true } },
  cerradaPor: { select: { nombre: true } },
} as const;
type ReservaBd = Prisma.ReservaGetPayload<{ include: typeof INCLUIR }>;

const minusculaInicial = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const tipoCorto = (nombre: string) => minusculaInicial(nombre).replace(/^pan /, '');

/** Reservas (SPEC-011 y SPEC-012). Crear, confirmar o cancelar NO toca caja ni turnos; solo "Entregar" es una venta. */
@Injectable()
export class ReservasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reloj: Reloj,
    private readonly carros: CarrosService,
  ) {}

  // ─── Configuración ───

  async configuracion(): Promise<Config> {
    const c = await this.prisma.configuracionNegocio.findUnique({ where: { id: 1 } });
    if (!c) {
      const tipos = await this.prisma.tipoPan.findMany({ where: { activo: true }, select: { id: true, nombre: true } });
      return { ...RESERVAS_POR_DEFECTO, reservaCupoFuturo: cupoPorDefecto(tipos), horario: NEGOCIO_POR_DEFECTO.horario };
    }
    return {
      reservasActivas: c.reservasActivas,
      reservaMaxPanes: c.reservaMaxPanes,
      reservaAnticipacionMin: c.reservaAnticipacionMin,
      reservaDiasMaximos: c.reservaDiasMaximos,
      reservaToleranciaMin: c.reservaToleranciaMin,
      reservaCancelarHastaMin: c.reservaCancelarHastaMin,
      reservaMaxActivasPorDia: c.reservaMaxActivasPorDia,
      reservaCupoFuturo: (c.reservaCupoFuturo ?? {}) as Record<string, number>,
      reservaRecordatorioMin: c.reservaRecordatorioMin ?? RESERVAS_POR_DEFECTO.reservaRecordatorioMin,
      horario: c.horario as unknown as DiaHorario[],
    };
  }

  async guardarConfiguracion(d: ConfiguracionReservas, adminId: number): Promise<ConfiguracionReservas> {
    const existe = await this.prisma.configuracionNegocio.findUnique({ where: { id: 1 }, select: { id: true } });
    const datos = { ...d, actualizadoPorId: adminId };
    if (existe) await this.prisma.configuracionNegocio.update({ where: { id: 1 }, data: datos });
    else await this.prisma.configuracionNegocio.create({ data: { id: 1, ...NEGOCIO_POR_DEFECTO, horario: NEGOCIO_POR_DEFECTO.horario as unknown as object[], ...datos } });
    const { horario: _h, ...resto } = await this.configuracion();
    return resto;
  }

  // ─── Cliente (SPEC-011) ───

  async opciones(usuarioId: number): Promise<OpcionesReservaApi> {
    const [cfg, perfil, tipos] = await Promise.all([
      this.configuracion(),
      this.prisma.perfilCliente.findUnique({ where: { usuarioId }, select: { clienteId: true } }),
      this.tiposActivos(),
    ]);
    const ahora = this.reloj.ahora();
    const hoy = fechaNegocio(ahora);
    const [stock, activas] = await Promise.all([this.carros.stock(hoy), activasPorTipo(this.prisma, hoy)]);
    const queda = new Map(stock.tipos.map((t) => [t.tipoPanId, t.queda]));
    return {
      activas: cfg.reservasActivas,
      vinculado: !!perfil?.clienteId,
      maxPanes: cfg.reservaMaxPanes,
      dias: diasReservables(ahora, cfg.horario, cfg.reservaDiasMaximos, cfg.reservaAnticipacionMin),
      tipos: tipos.map((t) => ({ ...t, disponibleAprox: redondearDisponible((queda.get(t.id) ?? 0) - (activas.get(t.id) ?? 0)) })),
    };
  }

  async estimar(usuarioId: number, d: EstimarReservaEntrada) {
    await this.clienteDe(usuarioId);
    return this.calcular(d.lineas);
  }

  async crear(usuarioId: number, d: CrearReservaEntrada): Promise<ReservaApi> {
    const clienteId = await this.clienteDe(usuarioId);
    const cfg = await this.configuracion();
    if (!cfg.reservasActivas) throw new ConflictException(MENSAJES_RESERVA.pausadas);
    const pedidos = d.lineas.reduce((s, l) => s + l.cantidad, 0);
    if (pedidos > cfg.reservaMaxPanes) throw new ErrorValidacion(`Puedes reservar hasta ${cfg.reservaMaxPanes} panes por reserva`);
    const ahora = this.reloj.ahora();
    const error = validarRetiro(ahora, d.fecha, d.hora, cfg.horario, cfg.reservaDiasMaximos, cfg.reservaAnticipacionMin);
    if (error) throw error.status === 400 ? new ErrorValidacion(error.mensaje) : new ConflictException(error.mensaje);
    const { estimado, nombres } = await this.calcular(d.lineas);
    const retiroEn = instanteLaPaz(d.fecha, d.hora);

    const id = await this.prisma.$transaction(async (tx) => {
      await bloquearDiaReservas(tx, d.fecha);
      const mias = await tx.reserva.count({ where: { clienteId, fechaRetiro: aFechaBd(d.fecha), estado: { in: ESTADOS_ACTIVOS }, limiteEn: { gte: ahora } } });
      if (mias >= cfg.reservaMaxActivasPorDia) throw new ConflictException(`Ya tienes ${mias} reservas para ese día`);
      const libre = await this.disponibles(tx, d.fecha, cfg);
      for (const l of estimado.lineas) {
        if (l.panesEntregados > (libre.get(l.tipoPanId) ?? 0)) {
          throw new ConflictException(`No hay suficiente ${minusculaInicial(nombres.get(l.tipoPanId)!)} para tu reserva. Prueba con menos o consulta en mostrador.`);
        }
      }
      const r = await tx.reserva.create({
        data: {
          clienteId,
          usuarioId,
          fechaRetiro: aFechaBd(d.fecha),
          retiroEn,
          limiteEn: new Date(retiroEn.getTime() + cfg.reservaToleranciaMin * 60_000),
          montoEstimadoCentavos: estimado.totalEstimadoCentavos,
          nota: d.nota ?? null,
          creadaEn: ahora,
          lineas: {
            create: estimado.lineas.map((l) => ({
              tipoPanId: l.tipoPanId,
              cantidad: l.cantidad,
              panesEntregados: l.panesEntregados,
              precioCentavosSnapshot: l.precioCentavos,
              montoEstimadoCentavos: l.montoEstimadoCentavos,
            })),
          },
        },
        select: { id: true },
      });
      await registrarHistorial(tx, r.id, null, 'PENDIENTE', usuarioId);
      return r.id;
    });
    return this.obtener(id, cfg);
  }

  async mias(usuarioId: number, filtro: unknown): Promise<ReservaApi[]> {
    const cfg = await this.configuracion();
    const ahora = this.reloj.ahora();
    const filas = await this.prisma.reserva.findMany({ where: { usuarioId }, include: INCLUIR, orderBy: { retiroEn: 'desc' }, take: 60 });
    const lista = filas.map((r) => this.aApi(r, cfg, ahora, false));
    const activas = (r: ReservaApi) => ESTADOS_ACTIVOS.includes(r.estado);
    return filtro === 'historial' ? lista.filter((r) => !activas(r)) : lista.filter(activas).reverse();
  }

  async cancelarCliente(usuarioId: number, id: number): Promise<ReservaApi> {
    const cfg = await this.configuracion();
    const previa = await this.buscar(id);
    if (previa.usuarioId !== usuarioId) throw new NotFoundException(MENSAJES_RESERVA.noEncontrada);
    await this.prisma.$transaction(async (tx) => {
      await bloquearDiaReservas(tx, deFechaBd(previa.fechaRetiro));
      const r = await tx.reserva.findUnique({ where: { id } });
      const ahora = this.reloj.ahora();
      const visible = estadoVisible(r!.estado, r!.limiteEn, ahora);
      if (!ESTADOS_ACTIVOS.includes(visible)) throw new ConflictException(MENSAJES_RESERVA.noCancelable);
      if (visible === 'CONFIRMADA' && ahora.getTime() > r!.retiroEn.getTime() - cfg.reservaCancelarHastaMin * 60_000) {
        throw new ConflictException(`Ya no puedes cancelar: faltan menos de ${cfg.reservaCancelarHastaMin} minutos. Llámanos o escríbenos por WhatsApp.`);
      }
      await tx.reserva.update({ where: { id }, data: { estado: 'CANCELADA', cerradaEn: ahora, cerradaPorId: usuarioId } });
      await registrarHistorial(tx, id, r!.estado, 'CANCELADA', usuarioId, 'Cancelada por el cliente');
    });
    return this.obtener(id, cfg);
  }

  // ─── Mostrador (SPEC-012) ───

  /**
   * Confirmar (§6.1). "Listo ahora" valida el disponible actual; "Listo a las HH:MM" no (R4).
   * Con cambios solo se reducen cantidades (R3); la yapa se recalcula con /shared y el precio vigente.
   */
  async confirmar(id: number, personaId: number, d: Partial<ConfirmarReservaEntrada> = {}): Promise<ReservaApi> {
    const cfg = await this.configuracion();
    const previa = await this.buscar(id);
    const fecha = deFechaBd(previa.fechaRetiro);
    await this.prisma.$transaction(async (tx) => {
      await bloquearDiaReservas(tx, fecha);
      const r = await tx.reserva.findUnique({ where: { id }, include: INCLUIR });
      const ahora = this.reloj.ahora();
      if (!r) throw new NotFoundException(MENSAJES_RESERVA.noEncontrada);
      this.exigirPendiente(r, ahora);
      if (fecha !== fechaNegocio(ahora)) throw new ConflictException(MENSAJES_RESERVA.soloHoy);

      let listoA: Date | null = null;
      if (d.listoA) {
        listoA = instanteLaPaz(fecha, d.listoA);
        if (listoA.getTime() > r.limiteEn.getTime()) throw new ErrorValidacion(MENSAJES_RESERVA.listoTarde);
        if (listoA.getTime() < ahora.getTime() - 60_000) throw new ErrorValidacion(MENSAJES_RESERVA.listoPasado);
      }

      // Confirmar con cambios: solo bajar cantidades.
      let lineas = r.lineas.map((l) => ({ ...l }));
      let conCambios = false;
      if (d.lineas) {
        const tipos = new Map<number, TipoPanCalculo>((await this.tiposActivos()).map((t) => [t.id, t]));
        for (const c of d.lineas) {
          const l = lineas.find((x) => x.tipoPanId === c.tipoPanId);
          if (!l || c.cantidad > l.cantidad) throw new ErrorValidacion(MENSAJES_RESERVA.soloReducir);
          if (c.cantidad < l.cantidad) {
            const tipo = tipos.get(l.tipoPanId) ?? { precioCentavos: l.precioCentavosSnapshot, vendajePorcentaje: 0, umbralVendajeCentavos: 0 };
            const calc = calcularLinea(tipo, 'CANTIDAD', c.cantidad);
            l.cantidadPedida = l.cantidadPedida ?? l.cantidad;
            l.cantidad = c.cantidad;
            l.panesEntregados = calc.panesEntregados;
            l.precioCentavosSnapshot = tipo.precioCentavos;
            l.montoEstimadoCentavos = calc.montoCentavos;
            conCambios = true;
          }
        }
        lineas = [...lineas];
      }

      if (!listoA) {
        const libre = await this.disponibles(tx, fecha, cfg, id);
        for (const l of lineas) {
          const hay = libre.get(l.tipoPanId) ?? 0;
          if (l.panesEntregados > hay) throw new ConflictException(`No alcanza el pan: disponible ${Math.max(0, hay)} ${tipoCorto(l.tipoPan.nombre)}`);
        }
      }

      if (conCambios) {
        for (const l of lineas) {
          await tx.lineaReserva.update({
            where: { id: l.id },
            data: { cantidad: l.cantidad, cantidadPedida: l.cantidadPedida, panesEntregados: l.panesEntregados, precioCentavosSnapshot: l.precioCentavosSnapshot, montoEstimadoCentavos: l.montoEstimadoCentavos },
          });
        }
      }
      await tx.reserva.update({
        where: { id },
        data: {
          estado: 'CONFIRMADA',
          confirmadaEn: ahora,
          confirmadaPorId: personaId,
          listoA,
          notaCajera: d.nota ?? null,
          confirmadaConCambios: conCambios,
          ...(conCambios ? { montoEstimadoCentavos: lineas.reduce((s, l) => s + l.montoEstimadoCentavos, 0) } : {}),
        },
      });
      await registrarHistorial(tx, id, 'PENDIENTE', 'CONFIRMADA', personaId, conCambios ? 'Confirmada con cambios' : listoA ? `Listo a las ${d.listoA}` : null);
    });
    return this.obtener(id, cfg);
  }

  async rechazar(id: number, personaId: number, motivo: string): Promise<ReservaApi> {
    return this.cerrar(id, personaId, 'RECHAZADA', motivo, ['PENDIENTE']);
  }

  async cancelarPorCaja(id: number, personaId: number, motivo: string): Promise<ReservaApi> {
    return this.cerrar(id, personaId, 'CANCELADA', motivo, ESTADOS_ACTIVOS);
  }

  /** §6.4 "No vino": una CONFIRMADA con la hora límite pasada pasa a VENCIDA y libera el pan. */
  async noVino(id: number, personaId: number): Promise<ReservaApi> {
    const cfg = await this.configuracion();
    const previa = await this.buscar(id);
    await this.prisma.$transaction(async (tx) => {
      await bloquearDiaReservas(tx, deFechaBd(previa.fechaRetiro));
      const r = await tx.reserva.findUnique({ where: { id } });
      const ahora = this.reloj.ahora();
      if (!r || r.estado !== 'CONFIRMADA') throw new ConflictException(MENSAJES_RESERVA.noConfirmada);
      if (r.limiteEn.getTime() >= ahora.getTime()) throw new ConflictException(MENSAJES_RESERVA.noVinoAntes);
      await tx.reserva.update({ where: { id }, data: { estado: 'VENCIDA', cerradaEn: ahora, cerradaPorId: personaId, motivo: 'No vino' } });
      await registrarHistorial(tx, id, 'CONFIRMADA', 'VENCIDA', personaId, 'No vino');
    });
    return this.obtener(id, cfg);
  }

  /** Lista de la caja (§5): pendientes, confirmadas, historial del día o mañana (solo consulta, R5). */
  async listaCaja(vista: unknown): Promise<ListaReservasCajaApi> {
    const cfg = await this.configuracion();
    const ahora = this.reloj.ahora();
    const hoy = fechaNegocio(ahora);
    const manana = sumarDias(hoy, 1);
    const fecha = vista === 'manana' ? manana : hoy;
    const [filas, tipos, stock, cuentaManana] = await Promise.all([
      this.prisma.reserva.findMany({ where: { fechaRetiro: aFechaBd(fecha) }, include: INCLUIR }),
      this.tiposActivos(),
      this.carros.stock(hoy),
      this.prisma.reserva.count({ where: { fechaRetiro: aFechaBd(manana), estado: { in: ESTADOS_ACTIVOS } } }),
    ]);
    const mapa = new Map<number, TipoPanCalculo>(tipos.map((t) => [t.id, t]));
    let lista = filas.map((r) => this.aApi(r, cfg, ahora, true, mapa));
    if (vista === 'pendientes') lista = lista.filter((r) => r.estado === 'PENDIENTE').sort((a, b) => a.creadaEn.localeCompare(b.creadaEn));
    else if (vista === 'confirmadas') lista = lista.filter((r) => r.estado === 'CONFIRMADA' || (r.estado === 'VENCIDA' && filas.find((f) => f.id === r.id)?.estado === 'CONFIRMADA')).sort((a, b) => a.retiroEn.localeCompare(b.retiroEn));
    else if (vista === 'historial') lista = lista.filter((r) => !ESTADOS_ACTIVOS.includes(filas.find((f) => f.id === r.id)!.estado)).sort((a, b) => b.retiroEn.localeCompare(a.retiroEn));
    else lista = lista.sort((a, b) => a.retiroEn.localeCompare(b.retiroEn));

    const confirmado = this.confirmadoPorTipo(filas.filter(() => fecha === hoy));
    return {
      reservas: lista,
      manana: cuentaManana,
      disponible: tipos.map((t) => ({
        tipoPanId: t.id,
        nombre: t.nombre,
        queda: stock.tipos.find((s) => s.tipoPanId === t.id)?.queda ?? 0,
        confirmado: confirmado.get(t.id) ?? 0,
      })),
    };
  }

  /** Consulta liviana cada 15 s (§4): pendientes de hoy, la última, el recordatorio y los faltantes de E9. */
  async resumenCaja(): Promise<ResumenReservasCajaApi> {
    const cfg = await this.configuracion();
    const ahora = this.reloj.ahora();
    const hoy = fechaNegocio(ahora);
    const [filas, stock] = await Promise.all([
      this.prisma.reserva.findMany({ where: { fechaRetiro: aFechaBd(hoy), estado: { in: ESTADOS_ACTIVOS } }, include: INCLUIR }),
      this.carros.stock(hoy),
    ]);
    const pendientes = filas.filter((r) => estadoVisible(r.estado, r.limiteEn, ahora) === 'PENDIENTE').sort((a, b) => a.creadaEn.getTime() - b.creadaEn.getTime());
    const ultima = pendientes.at(-1);
    const confirmado = this.confirmadoPorTipo(filas);
    const faltantes: FaltanteApi[] = stock.tipos
      .map((t) => ({ tipoPanId: t.tipoPanId, nombre: t.nombre, faltan: (confirmado.get(t.tipoPanId) ?? 0) - t.queda }))
      .filter((f) => f.faltan > 0);
    return {
      pendientes: pendientes.length,
      ultima: ultima
        ? {
            id: ultima.id,
            creadaEn: ultima.creadaEn.toISOString(),
            cliente: ultima.cliente.nombre,
            resumen: ultima.lineas.map((l) => `${l.cantidad} ${tipoCorto(l.tipoPan.nombre)}`).join(' + '),
            hora: formatearHora(ultima.retiroEn),
          }
        : null,
      pendienteMasAntigua: pendientes[0]?.creadaEn.toISOString() ?? null,
      recordatorioMin: cfg.reservaRecordatorioMin,
      faltantes,
    };
  }

  // ─── Tarea programada (E2.3): idempotente ───

  async vencer(): Promise<{ vencidas: number }> {
    const ahora = this.reloj.ahora();
    const candidatas = await this.prisma.reserva.findMany({
      where: { estado: { in: ESTADOS_ACTIVOS }, limiteEn: { lt: ahora } },
      select: { id: true, fechaRetiro: true },
      take: 500,
    });
    const porDia = new Map<string, number[]>();
    for (const c of candidatas) {
      const f = deFechaBd(c.fechaRetiro);
      porDia.set(f, [...(porDia.get(f) ?? []), c.id]);
    }
    let vencidas = 0;
    for (const [fecha, ids] of porDia) {
      vencidas += await this.prisma.$transaction(async (tx) => {
        await bloquearDiaReservas(tx, fecha);
        const vigentes = await tx.reserva.findMany({ where: { id: { in: ids }, estado: { in: ESTADOS_ACTIVOS }, limiteEn: { lt: ahora } }, select: { id: true, estado: true } });
        for (const r of vigentes) {
          await tx.reserva.update({ where: { id: r.id }, data: { estado: 'VENCIDA', cerradaEn: ahora } });
          await registrarHistorial(tx, r.id, r.estado, 'VENCIDA', null, 'Pasó la hora límite');
        }
        return vigentes.length;
      });
    }
    return { vencidas };
  }

  // ─── Admin ───

  async listar(fecha: unknown, estado: unknown): Promise<ReservaApi[]> {
    const f = typeof fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : fechaNegocio(this.reloj.ahora());
    const cfg = await this.configuracion();
    const filas = await this.prisma.reserva.findMany({
      where: { fechaRetiro: aFechaBd(f), ...(typeof estado === 'string' && estado ? { estado: estado as EstadoReserva } : {}) },
      include: INCLUIR,
      orderBy: { retiroEn: 'asc' },
    });
    const ahora = this.reloj.ahora();
    return filas.map((r) => this.aApi(r, cfg, ahora, true));
  }

  // ─── Internos ───

  /** 409 claro si otra persona ya la atendió (§7, concurrencia). */
  private exigirPendiente(r: ReservaBd, ahora: Date): void {
    if (estadoVisible(r.estado, r.limiteEn, ahora) === 'PENDIENTE') return;
    const quien = r.estado === 'CONFIRMADA' ? r.confirmadaPor?.nombre : r.cerradaPor?.nombre;
    if (quien && r.estado !== 'CANCELADA') throw new ConflictException(`Esta reserva ya fue atendida por ${quien}`);
    throw new ConflictException(MENSAJES_RESERVA.noPendiente);
  }

  private async cerrar(id: number, personaId: number, estado: EstadoReserva, motivo: string, desde: EstadoReserva[]): Promise<ReservaApi> {
    const cfg = await this.configuracion();
    const previa = await this.buscar(id);
    await this.prisma.$transaction(async (tx) => {
      await bloquearDiaReservas(tx, deFechaBd(previa.fechaRetiro));
      const r = await tx.reserva.findUnique({ where: { id }, include: INCLUIR });
      const ahora = this.reloj.ahora();
      if (!r) throw new NotFoundException(MENSAJES_RESERVA.noEncontrada);
      if (!desde.includes(estadoVisible(r.estado, r.limiteEn, ahora))) {
        if (desde.length === 1) this.exigirPendiente(r, ahora);
        throw new ConflictException(MENSAJES_RESERVA.noCancelable);
      }
      await tx.reserva.update({ where: { id }, data: { estado, motivo, cerradaEn: ahora, cerradaPorId: personaId } });
      await registrarHistorial(tx, id, r.estado, estado, personaId, motivo);
    });
    return this.obtener(id, cfg);
  }

  /** Panes (con yapa) de reservas CONFIRMADAS aún no entregadas, por tipo (E9). */
  private confirmadoPorTipo(filas: { estado: EstadoReserva; lineas: { tipoPanId: number; panesEntregados: number }[] }[]): Map<number, number> {
    const m = new Map<number, number>();
    for (const r of filas.filter((x) => x.estado === 'CONFIRMADA')) for (const l of r.lineas) m.set(l.tipoPanId, (m.get(l.tipoPanId) ?? 0) + l.panesEntregados);
    return m;
  }

  private async clienteDe(usuarioId: number): Promise<number> {
    const p = await this.prisma.perfilCliente.findUnique({ where: { usuarioId }, select: { clienteId: true } });
    if (!p?.clienteId) throw new ForbiddenException(MENSAJES_RESERVA.sinVinculo);
    return p.clienteId;
  }

  private async tiposActivos() {
    return this.prisma.tipoPan.findMany({
      where: { activo: true },
      select: { id: true, nombre: true, precioCentavos: true, vendajePorcentaje: true, umbralVendajeCentavos: true },
      orderBy: { id: 'asc' },
    });
  }

  private async calcular(lineas: { tipoPanId: number; cantidad: number }[]) {
    const tipos = await this.tiposActivos();
    const mapa = new Map<number, TipoPanCalculo>(tipos.map((t) => [t.id, t]));
    if (lineas.some((l) => !mapa.has(l.tipoPanId))) throw new ErrorValidacion(MENSAJES_RESERVA.tipoNoDisponible);
    return { estimado: estimarReserva(lineas, mapa), nombres: new Map(tipos.map((t) => [t.id, t.nombre])) };
  }

  /** Lo que se puede reservar por tipo: hoy = queda − activas; futuro = cupo − activas (P2). */
  private async disponibles(tx: Tx, fecha: string, cfg: Config, excluir?: number): Promise<Map<number, number>> {
    const activas = await activasPorTipo(tx, fecha, excluir);
    const hoy = fechaNegocio(this.reloj.ahora());
    const base = new Map<number, number>();
    if (fecha === hoy) {
      for (const t of (await this.carros.stock(fecha)).tipos) base.set(t.tipoPanId, t.queda);
    } else {
      for (const [id, cupo] of Object.entries(cfg.reservaCupoFuturo)) base.set(Number(id), cupo);
    }
    return new Map([...base].map(([id, b]) => [id, b - (activas.get(id) ?? 0)]));
  }

  private async buscar(id: number) {
    const r = Number.isInteger(id) && id > 0 ? await this.prisma.reserva.findUnique({ where: { id } }) : null;
    if (!r) throw new NotFoundException(MENSAJES_RESERVA.noEncontrada);
    return r;
  }

  private async obtener(id: number, cfg: Config): Promise<ReservaApi> {
    const r = await this.prisma.reserva.findUnique({ where: { id }, include: INCLUIR });
    return this.aApi(r!, cfg, this.reloj.ahora(), false);
  }

  private aApi(r: ReservaBd, cfg: Config, ahora: Date, personal: boolean, tiposVigentes?: Map<number, TipoPanCalculo>): ReservaApi {
    const estado = estadoVisible(r.estado, r.limiteEn, ahora);
    const puedeCancelar =
      estado === 'PENDIENTE' || (estado === 'CONFIRMADA' && ahora.getTime() <= r.retiroEn.getTime() - cfg.reservaCancelarHastaMin * 60_000);
    let estimadoVigenteCentavos: number | undefined;
    if (tiposVigentes) {
      estimadoVigenteCentavos = r.lineas.reduce((s, l) => {
        const t = tiposVigentes.get(l.tipoPanId);
        return s + (t ? calcularLinea(t, 'CANTIDAD', l.cantidad).montoCentavos : l.montoEstimadoCentavos);
      }, 0);
    }
    return {
      id: r.id,
      fechaRetiro: deFechaBd(r.fechaRetiro),
      hora: formatearHora(r.retiroEn),
      retiroEn: r.retiroEn.toISOString(),
      limiteEn: r.limiteEn.toISOString(),
      estado,
      montoEstimadoCentavos: r.montoEstimadoCentavos,
      nota: r.nota,
      motivo: r.motivo,
      creadaEn: r.creadaEn.toISOString(),
      confirmadaEn: r.confirmadaEn?.toISOString() ?? null,
      listoA: r.listoA ? formatearHora(r.listoA) : null,
      notaCajera: r.notaCajera,
      confirmadaConCambios: r.confirmadaConCambios,
      lineas: r.lineas.map((l) => ({
        tipoPanId: l.tipoPanId,
        nombre: l.tipoPan.nombre,
        cantidad: l.cantidad,
        cantidadPedida: l.cantidadPedida ?? null,
        panesEntregados: l.panesEntregados,
        montoEstimadoCentavos: l.montoEstimadoCentavos,
      })),
      puedeCancelar,
      ...(personal
        ? {
            cliente: { id: r.cliente.id, nombre: r.cliente.nombre, celular: r.cliente.celular },
            atendidaPor: r.cerradaPor?.nombre ?? r.confirmadaPor?.nombre ?? null,
            ...(estimadoVigenteCentavos !== undefined ? { estimadoVigenteCentavos } : {}),
          }
        : {}),
    };
  }
}

import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, TipoPan } from '@prisma/client';
import {
  calcularLinea,
  ErrorMontoInsuficiente,
  ErrorValorInvalido,
  fechaNegocio,
  recortarATipo,
  type CrearVentaEntrada,
  type FiltroVentas,
  type LineaCalculadaApi,
  type PrevisualizacionVenta,
  type VentaApi,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Reloj } from '../comun/reloj';
import { ErrorValidacion } from '../comun/validar-con.pipe';
import { TurnosService } from '../turnos/turnos.service';
import { aVentaApi, INCLUIR_VENTA, nombresDeTipos } from './venta-api';
import { marcarEntregada, prepararEntrega } from '../reservas/transiciones';
import { exigirDiaAbierto } from '../cierres/dia-cerrado';

export const MENSAJES_VENTA = {
  montoInsuficiente: 'Monto insuficiente para 1 pan',
  cantidadInvalida: 'Ingresa una cantidad válida',
  sinCaja: 'Abre la caja antes de vender',
  clienteNoEncontrado: 'Cliente no encontrado',
  tipoNoDisponible: 'Tipo de pan no disponible',
} as const;

type Tx = Prisma.TransactionClient;

@Injectable()
export class VentasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly turnos: TurnosService,
    private readonly reloj: Reloj,
  ) {}

  /** Calcula sin guardar, con los precios vigentes. */
  previsualizar(datos: CrearVentaEntrada): Promise<PrevisualizacionVenta> {
    return this.calcular(datos, this.prisma);
  }

  /** Crea la venta en una transacción: turno abierto, cliente, recálculo y snapshots. */
  async crear(cajeroId: number, datos: CrearVentaEntrada): Promise<VentaApi> {
    return this.prisma.$transaction(async (tx) => {
      // Mismo candado que el cierre de caja: la venta no puede quedar fuera del arqueo.
      await this.turnos.bloquearCajero(tx, cajeroId);
      // SPEC-015: con uuid, la misma venta enviada dos veces se guarda una sola vez.
      if (datos.uuid) {
        const existente = await tx.venta.findUnique({ where: { uuid: datos.uuid }, include: INCLUIR_VENTA });
        if (existente) return aVentaApi(existente, await nombresDeTipos(tx));
      }
      const turno = await this.turnos.exigirTurnoAbierto(cajeroId, tx).catch((e: unknown) => {
        if (e instanceof ConflictException) throw new ConflictException(MENSAJES_VENTA.sinCaja);
        throw e;
      });

      // SPEC-014 §3: con el día cerrado no se vende.
      await exigirDiaAbierto(tx, fechaNegocio(this.reloj.ahora()));

      // SPEC-012: "Entregar" una reserva CONFIRMADA de hoy; la venta queda con su cliente.
      const ahoraReserva = this.reloj.ahora();
      const reserva = datos.reservaId ? await prepararEntrega(tx, datos.reservaId, ahoraReserva) : null;
      if (reserva) datos = { ...datos, clienteId: reserva.clienteId };

      if (datos.clienteId !== null) {
        const cliente = await tx.cliente.findUnique({ where: { id: datos.clienteId }, select: { id: true } });
        if (!cliente) throw new NotFoundException(MENSAJES_VENTA.clienteNoEncontrado);
      }

      // El backend es la autoridad: recalcula con precios vigentes e ignora cualquier monto enviado.
      const calculo = await this.calcular(datos, tx);
      const ahora = this.reloj.ahora();

      const venta = await tx.venta.create({
        data: {
          turnoId: turno.id,
          cajeroId,
          clienteId: datos.clienteId,
          fechaNegocio: new Date(`${fechaNegocio(ahora)}T00:00:00.000Z`),
          creadaEn: ahora,
          totalCentavos: calculo.totalCentavos,
          metodoPago: datos.metodoPago,
          reservaId: datos.reservaId ?? null,
          uuid: datos.uuid ?? null,
          lineas: {
            create: calculo.lineas.map((l) => ({
              tipoPanId: l.tipoPanId,
              modo: l.modo,
              valorIngresado: l.valorIngresado,
              precioCentavosSnapshot: l.precioCentavosSnapshot,
              vendajePorcentajeSnapshot: l.vendajePorcentajeSnapshot,
              umbralVendajeSnapshot: l.umbralVendajeSnapshot,
              panesPagados: l.panesPagados,
              panesVendaje: l.panesVendaje,
              panesEntregados: l.panesEntregados,
              montoCentavos: l.montoCentavos,
            })),
          },
        },
        include: INCLUIR_VENTA,
      });
      if (datos.reservaId) await marcarEntregada(tx, datos.reservaId, venta.id, cajeroId, ahora);
      return aVentaApi(venta, await nombresDeTipos(tx));
    });
  }

  /**
   * Ventas con los filtros de SPEC-007 §3 (rango por fecha de negocio, método, cliente, cajero, estado).
   * Con tipo de pan, cada venta aporta solo la parte de ese tipo.
   */
  async buscar(filtro: FiltroVentas): Promise<VentaApi[]> {
    const desde = filtro.desde ?? this.hoy();
    const hasta = filtro.hasta ?? desde;
    const ventas = await this.prisma.venta.findMany({
      where: {
        fechaNegocio: { gte: new Date(`${desde}T00:00:00.000Z`), lte: new Date(`${hasta}T00:00:00.000Z`) },
        ...(filtro.metodoPago && { metodoPago: filtro.metodoPago }),
        ...(filtro.clienteId !== undefined && { clienteId: filtro.clienteId }),
        ...(filtro.cajeroId !== undefined && { cajeroId: filtro.cajeroId }),
        ...(filtro.estado && { estado: filtro.estado }),
      },
      include: INCLUIR_VENTA,
      orderBy: [{ creadaEn: 'desc' }, { id: 'desc' }],
    });
    const nombres = await nombresDeTipos(this.prisma);
    return ventas
      .map((v) => recortarATipo(aVentaApi(v, nombres), filtro.tipoPanId))
      .filter((v): v is VentaApi => v !== null);
  }

  hoy(): string {
    return fechaNegocio(this.reloj.ahora());
  }

  /** Ventas del turno abierto del cajero, la más reciente primero. */
  async delTurnoActual(cajeroId: number): Promise<VentaApi[]> {
    const turno = await this.turnos.exigirTurnoAbierto(cajeroId);
    const ventas = await this.prisma.venta.findMany({
      where: { turnoId: turno.id },
      include: INCLUIR_VENTA,
      orderBy: [{ creadaEn: 'desc' }, { id: 'desc' }],
    });
    const nombres = await nombresDeTipos(this.prisma);
    return ventas.map((v) => aVentaApi(v, nombres));
  }

  private async calcular(datos: CrearVentaEntrada, tx: Tx): Promise<PrevisualizacionVenta> {
    const ids = datos.lineas.map((l) => l.tipoPanId);
    const tipos = await tx.tipoPan.findMany({ where: { id: { in: ids }, activo: true } });
    const porId = new Map<number, TipoPan>(tipos.map((t) => [t.id, t]));

    const lineas: LineaCalculadaApi[] = datos.lineas.map((l) => {
      const tipo = porId.get(l.tipoPanId);
      if (!tipo) throw new ErrorValidacion(MENSAJES_VENTA.tipoNoDisponible);
      return {
        tipoPanId: tipo.id,
        tipoPanNombre: tipo.nombre,
        modo: l.modo,
        valorIngresado: l.valor,
        precioCentavosSnapshot: tipo.precioCentavos,
        vendajePorcentajeSnapshot: tipo.vendajePorcentaje,
        umbralVendajeSnapshot: tipo.umbralVendajeCentavos,
        ...this.calcularLineaOError(tipo, l.modo, l.valor),
      };
    });

    return {
      lineas,
      totalCentavos: lineas.reduce((s, l) => s + l.montoCentavos, 0),
      totalPanesEntregados: lineas.reduce((s, l) => s + l.panesEntregados, 0),
    };
  }

  private calcularLineaOError(tipo: TipoPan, modo: CrearVentaEntrada['lineas'][number]['modo'], valor: number) {
    try {
      return calcularLinea(tipo, modo, valor);
    } catch (e) {
      if (e instanceof ErrorMontoInsuficiente) throw new ErrorValidacion(MENSAJES_VENTA.montoInsuficiente);
      if (e instanceof ErrorValorInvalido) throw new ErrorValidacion(MENSAJES_VENTA.cantidadInvalida);
      throw e;
    }
  }

}


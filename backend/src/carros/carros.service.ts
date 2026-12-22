import { exigirDiaAbierto } from '../cierres/dia-cerrado';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { Carro } from '@prisma/client';
import {
  calcularStock,
  calcularTotalCarro,
  fechaNegocio,
  problemaLatas,
  type CarroApi,
  type CrearCarroEntrada,
  type EditarCarroEntrada,
  type StockApi,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Reloj } from '../comun/reloj';
import { ErrorValidacion } from '../comun/validar-con.pipe';

export const MENSAJES_CARRO = {
  fechaFutura: 'No puedes registrar carros de una fecha futura',
  noEncontrado: 'Carro no encontrado',
  tipoNoDisponible: 'Tipo de pan no disponible',
} as const;

/** Espacio del candado de PostgreSQL para numerar carros por fecha. */
export const CANDADO_CARROS = 4;

type CarroConNombres = Carro & { tipoPan: { nombre: string }; registradoPor: { nombre: string } };
export const INCLUIR_CARRO = { tipoPan: { select: { nombre: true } }, registradoPor: { select: { nombre: true } } } as const;
const INCLUIR = INCLUIR_CARRO;

/** 'YYYY-MM-DD' → Date para columnas @db.Date */
const aFechaBd = (fecha: string) => new Date(`${fecha}T00:00:00.000Z`);

export function aCarroApi(c: CarroConNombres): CarroApi {
  return {
    id: c.id,
    fecha: c.fechaNegocio.toISOString().slice(0, 10),
    numeroDelDia: c.numeroDelDia,
    tipoPanId: c.tipoPanId,
    tipoPanNombre: c.tipoPan.nombre,
    latasCompletas: c.latasCompletas,
    panesPorLata: c.panesPorLata,
    panesUltimaLata: c.panesUltimaLata,
    totalPanes: c.totalPanes,
    registradoPorNombre: c.registradoPor.nombre,
    registradoEn: c.registradoEn.toISOString(),
  };
}

@Injectable()
export class CarrosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reloj: Reloj,
  ) {}

  hoy(): string {
    return fechaNegocio(this.reloj.ahora());
  }

  async crear(usuarioId: number, d: CrearCarroEntrada): Promise<CarroApi> {
    if (d.fecha > this.hoy()) throw new ErrorValidacion(MENSAJES_CARRO.fechaFutura);
    await this.exigirTipo(d.tipoPanId);

    return this.prisma.$transaction(async (tx) => {
      // Candado por fecha: dos registros a la vez no reciben el mismo número.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CANDADO_CARROS}::int, ${Number(d.fecha.replace(/-/g, ''))}::int)`;
      await exigirDiaAbierto(tx, d.fecha); // SPEC-014 §3
      const ultimo = await tx.carro.findFirst({
        where: { fechaNegocio: aFechaBd(d.fecha) },
        orderBy: { numeroDelDia: 'desc' },
        select: { numeroDelDia: true },
      });
      const carro = await tx.carro.create({
        data: {
          fechaNegocio: aFechaBd(d.fecha),
          numeroDelDia: (ultimo?.numeroDelDia ?? 0) + 1,
          tipoPanId: d.tipoPanId,
          latasCompletas: d.latasCompletas,
          panesPorLata: d.panesPorLata,
          panesUltimaLata: d.panesUltimaLata,
          totalPanes: calcularTotalCarro(d),
          registradoPorId: usuarioId,
          registradoEn: this.reloj.ahora(),
        },
        include: INCLUIR,
      });
      return aCarroApi(carro);
    });
  }

  async listar(fecha: string = this.hoy()): Promise<CarroApi[]> {
    const carros = await this.prisma.carro.findMany({
      where: { fechaNegocio: aFechaBd(fecha) },
      include: INCLUIR,
      orderBy: { numeroDelDia: 'asc' },
    });
    return carros.map(aCarroApi);
  }

  async editar(id: number, cambios: EditarCarroEntrada): Promise<CarroApi> {
    const actual = await this.buscar(id);
    const nuevo = {
      tipoPanId: cambios.tipoPanId ?? actual.tipoPanId,
      latasCompletas: cambios.latasCompletas ?? actual.latasCompletas,
      panesPorLata: cambios.panesPorLata ?? actual.panesPorLata,
      panesUltimaLata: cambios.panesUltimaLata ?? actual.panesUltimaLata,
    };
    const problema = problemaLatas(nuevo);
    if (problema) throw new ErrorValidacion(problema);
    if (cambios.tipoPanId !== undefined) await this.exigirTipo(cambios.tipoPanId);

    const carro = await this.prisma.carro.update({
      where: { id },
      data: { ...nuevo, totalPanes: calcularTotalCarro(nuevo) },
      include: INCLUIR,
    });
    return aCarroApi(carro);
  }

  /** Elimina un registro erróneo. Los demás carros conservan su número. */
  async eliminar(id: number): Promise<{ ok: true }> {
    await this.buscar(id);
    await this.prisma.carro.delete({ where: { id } });
    return { ok: true };
  }

  /** stock(tipo, fecha) = Σ panes de carros − Σ panesEntregados de ventas VÁLIDAS de esa fecha. */
  async stock(fecha: string = this.hoy()): Promise<StockApi> {
    const dia = aFechaBd(fecha);
    const [tipos, carros, ventas] = await Promise.all([
      this.prisma.tipoPan.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.carro.findMany({ where: { fechaNegocio: dia }, select: { tipoPanId: true, totalPanes: true } }),
      this.prisma.venta.findMany({ where: { fechaNegocio: dia, estado: 'VALIDA' }, include: { lineas: true } }),
    ]);

    const producido = new Map<number, number>();
    for (const c of carros) producido.set(c.tipoPanId, (producido.get(c.tipoPanId) ?? 0) + c.totalPanes);
    const entregado = new Map<number, number>();
    for (const l of ventas.flatMap((v) => v.lineas)) {
      entregado.set(l.tipoPanId, (entregado.get(l.tipoPanId) ?? 0) + l.panesEntregados);
    }

    return {
      fecha,
      tipos: tipos
        .filter((t) => t.activo || producido.has(t.id) || entregado.has(t.id))
        .map((t) => ({
          tipoPanId: t.id,
          nombre: t.nombre,
          ...calcularStock(producido.get(t.id) ?? 0, entregado.get(t.id) ?? 0),
        })),
    };
  }

  private async buscar(id: number): Promise<Carro> {
    const carro = Number.isInteger(id) && id > 0 ? await this.prisma.carro.findUnique({ where: { id } }) : null;
    if (!carro) throw new NotFoundException(MENSAJES_CARRO.noEncontrado);
    return carro;
  }

  private async exigirTipo(tipoPanId: number): Promise<void> {
    const tipo = await this.prisma.tipoPan.findUnique({ where: { id: tipoPanId }, select: { activo: true } });
    if (!tipo?.activo) throw new ErrorValidacion(MENSAJES_CARRO.tipoNoDisponible);
  }
}


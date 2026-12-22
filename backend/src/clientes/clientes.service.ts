import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Cliente, Prisma } from '@prisma/client';
import type {
  ClienteApi,
  ClienteConEstadisticasApi,
  CrearClienteEntrada,
  EditarClienteEntrada,
  HistorialClienteApi,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { aVentaApi, INCLUIR_VENTA, nombresDeTipos } from '../ventas/venta-api';

const MAX_RESULTADOS = 20;
const CAMPOS = { id: true, nombre: true, celular: true, ciNit: true, direccionTienda: true } as const;

export const MENSAJES_CLIENTE = { noEncontrado: 'Cliente no encontrado' } as const;

const aClienteApi = (c: Pick<Cliente, keyof typeof CAMPOS>): ClienteApi => ({
  id: c.id,
  nombre: c.nombre,
  celular: c.celular,
  ciNit: c.ciNit,
  direccionTienda: c.direccionTienda,
});

/** 409 "Ya existe…": no es un bloqueo; la pantalla ofrece "Usar ese" o "Crear igual" (forzar). */
export class DuplicadoClienteException extends ConflictException {
  constructor(campo: 'celular' | 'CI/NIT', existente: ClienteApi) {
    super({ statusCode: 409, message: `Ya existe un cliente con ese ${campo}: ${existente.nombre}. ¿Usar ese?`, existente });
  }
}

@Injectable()
export class ClientesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Con rango, agrega compras, total y última visita de ventas VÁLIDAS en ese rango (SPEC-007 §4). */
  async buscar(q?: string, rango?: { desde: string; hasta: string }): Promise<ClienteConEstadisticasApi[]> {
    const where: Prisma.ClienteWhereInput | undefined = q
      ? {
          OR: [
            { nombre: { contains: q, mode: 'insensitive' } },
            { celular: { contains: q } },
            { ciNit: { contains: q, mode: 'insensitive' } },
          ],
        }
      : undefined;
    const clientes = await this.prisma.cliente.findMany({
      where,
      select: CAMPOS,
      orderBy: q ? { nombre: 'asc' } : { creadoEn: 'desc' },
      take: rango ? undefined : MAX_RESULTADOS,
    });
    const lista: ClienteConEstadisticasApi[] = clientes.map(aClienteApi);
    if (!rango) return lista;

    const ventas = await this.prisma.venta.findMany({
      where: {
        estado: 'VALIDA',
        clienteId: { in: lista.map((c) => c.id) },
        fechaNegocio: { gte: new Date(`${rango.desde}T00:00:00.000Z`), lte: new Date(`${rango.hasta}T00:00:00.000Z`) },
      },
      select: { clienteId: true, totalCentavos: true, creadaEn: true },
    });
    const stats = new Map<number, { compras: number; totalCentavos: number; ultima: Date | null }>();
    for (const v of ventas) {
      const s = stats.get(v.clienteId!) ?? { compras: 0, totalCentavos: 0, ultima: null };
      s.compras++;
      s.totalCentavos += v.totalCentavos;
      if (!s.ultima || v.creadaEn > s.ultima) s.ultima = v.creadaEn;
      stats.set(v.clienteId!, s);
    }
    return lista
      .map((c) => {
        const s = stats.get(c.id);
        return { ...c, compras: s?.compras ?? 0, totalCentavos: s?.totalCentavos ?? 0, ultimaVisita: s?.ultima?.toISOString() ?? null };
      })
      .sort((a, b) => b.totalCentavos - a.totalCentavos || b.compras - a.compras || a.nombre.localeCompare(b.nombre))
      .slice(0, 200);
  }

  async crear(usuarioId: number, d: CrearClienteEntrada): Promise<ClienteApi> {
    if (!d.forzar) {
      for (const [campo, valor, nombreCampo] of [
        ['celular', d.celular, 'celular'],
        ['ciNit', d.ciNit, 'CI/NIT'],
      ] as const) {
        if (!valor) continue;
        const existente = await this.prisma.cliente.findFirst({ where: { [campo]: valor }, select: CAMPOS });
        if (existente) throw new DuplicadoClienteException(nombreCampo, aClienteApi(existente));
      }
    }
    const cliente = await this.prisma.cliente.create({
      data: {
        nombre: d.nombre,
        celular: d.celular ?? null,
        ciNit: d.ciNit ?? null,
        direccionTienda: d.direccionTienda ?? null,
        creadoPorId: usuarioId,
      },
      select: CAMPOS,
    });
    return aClienteApi(cliente);
  }

  async editar(id: number, d: EditarClienteEntrada): Promise<ClienteApi> {
    await this.exigir(id);
    const data: Prisma.ClienteUpdateInput = {};
    if (d.nombre !== undefined) data.nombre = d.nombre;
    if (d.celular !== undefined) data.celular = d.celular;
    if (d.ciNit !== undefined) data.ciNit = d.ciNit;
    if (d.direccionTienda !== undefined) data.direccionTienda = d.direccionTienda;
    return aClienteApi(await this.prisma.cliente.update({ where: { id }, data, select: CAMPOS }));
  }

  /** Ventas del cliente con totales. Las anuladas se muestran pero no suman. */
  async historial(id: number): Promise<HistorialClienteApi & { cliente: ClienteApi }> {
    const cliente = await this.exigir(id);
    const ventas = await this.prisma.venta.findMany({
      where: { clienteId: id },
      include: INCLUIR_VENTA,
      orderBy: [{ creadaEn: 'desc' }, { id: 'desc' }],
    });
    const nombres = await nombresDeTipos(this.prisma);
    const api = ventas.map((v) => aVentaApi(v, nombres));
    const validas = api.filter((v) => v.estado === 'VALIDA');
    return {
      cliente,
      ventas: api,
      ventasValidas: validas.length,
      totalCentavos: validas.reduce((s, v) => s + v.totalCentavos, 0),
      panesEntregados: validas.reduce((s, v) => s + v.totalPanesEntregados, 0),
    };
  }

  private async exigir(id: number): Promise<ClienteApi> {
    const c = Number.isInteger(id) && id > 0 ? await this.prisma.cliente.findUnique({ where: { id }, select: CAMPOS }) : null;
    if (!c) throw new NotFoundException(MENSAJES_CLIENTE.noEncontrado);
    return aClienteApi(c);
  }
}

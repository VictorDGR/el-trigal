import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, TipoPan } from '@prisma/client';
import {
  calcularTotalCarro,
  fechaNegocio,
  formatearBs,
  formatearFecha,
  horaCorregida,
  MENSAJES_SYNC,
  TOLERANCIA_FUTURO_MS,
  VentaSyncSchema,
  verificarVentaSync,
  type CarroSync,
  type CatalogoSyncApi,
  type ListaSyncAdminApi,
  type LoteCarros,
  type LoteVentas,
  type RechazoSyncApi,
  type RegistrarRechazoEntrada,
  type ResultadoSyncCarro,
  type ResultadoSyncVenta,
  type UsuarioSesion,
  type VentaSync,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Reloj } from '../comun/reloj';
import { TurnosService } from '../turnos/turnos.service';
import { aCarroApi, CANDADO_CARROS, CarrosService, INCLUIR_CARRO } from '../carros/carros.service';
import { aVentaApi, INCLUIR_VENTA, nombresDeTipos } from '../ventas/venta-api';
import { diaCerrado } from '../cierres/dia-cerrado';
import { eventoAuditoria } from '../outbox/eventos';

type Tx = Prisma.TransactionClient;
const aFechaBd = (fecha: string) => new Date(`${fecha}T00:00:00.000Z`);

/** Lo que llegó después del cierre, por fecha, para una sola AUDITORIA por lote (§8). */
type TrasCierre = Map<string, { ventas: number; montoCentavos: number; carros: number }>;

type Validacion =
  | { ok: false; motivo: string }
  | { ok: true; turnoId: number; hora: Date; relojDudoso: boolean; diferencia: boolean; diferenciaCentavos: number };

export const MENSAJES_SYNC_ADMIN = {
  noEncontrado: 'Rechazo no encontrado',
  yaResuelto: 'Ese rechazo ya está resuelto',
  soloVentas: 'Solo se pueden registrar ventas; los carros se resuelven con una nota',
  sinTurnoAbierto: 'El cajero no tiene un turno abierto. Regístrala en un turno de ajuste',
  cajeroNoEncontrado: 'Cajero no encontrado',
} as const;

/**
 * SPEC-015: sincronización de la caja local-first. Idempotente por UUID; procesa cada lote en orden
 * dentro del candado del cajero (el mismo de la venta en línea y del cierre de caja). Nada se descarta (E8).
 */
@Injectable()
export class SyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly turnos: TurnosService,
    private readonly carrosSvc: CarrosService,
    private readonly reloj: Reloj,
  ) {}

  // ─── Catálogo para operar sin conexión (§4) ───

  async catalogo(): Promise<CatalogoSyncApi> {
    const ahora = this.reloj.ahora();
    const fecha = fechaNegocio(ahora);
    const [tipos, clientes, stock, cerrado] = await Promise.all([
      this.prisma.tipoPan.findMany({
        where: { activo: true },
        select: { id: true, nombre: true, precioCentavos: true, vendajePorcentaje: true, umbralVendajeCentavos: true, panesPorLata: true },
        orderBy: { id: 'asc' },
      }),
      this.prisma.cliente.findMany({ select: { id: true, nombre: true, celular: true }, orderBy: { nombre: 'asc' } }),
      this.carrosSvc.stock(fecha),
      diaCerrado(this.prisma, fecha),
    ]);
    return { horaServidor: ahora.toISOString(), fecha, diaCerrado: cerrado, tipos, clientes, stock };
  }

  // ─── Ventas ───

  async ventas(usuario: UsuarioSesion, lote: LoteVentas): Promise<ResultadoSyncVenta[]> {
    await this.exigirPermiso(usuario, lote.cajeroId);
    const ahora = this.reloj.ahora();
    return this.prisma.$transaction(
      async (tx) => {
        await this.turnos.bloquearCajero(tx, lote.cajeroId);
        const nombres = await nombresDeTipos(tx);
        const tras: TrasCierre = new Map();
        const resultados: ResultadoSyncVenta[] = [];
        for (const v of lote.ventas) resultados.push(await this.unaVenta(tx, lote, v, ahora, nombres, tras));
        await this.auditarTrasCierre(tx, lote.cajeroId, tras, ahora);
        return resultados;
      },
      { timeout: 30_000 },
    );
  }

  private async unaVenta(tx: Tx, lote: LoteVentas, v: VentaSync, ahora: Date, nombres: Map<number, string>, tras: TrasCierre): Promise<ResultadoSyncVenta> {
    const existente = await tx.venta.findUnique({ where: { uuid: v.uuid }, include: INCLUIR_VENTA });
    if (existente) return { uuid: v.uuid, estado: 'YA_EXISTIA', venta: aVentaApi(existente, nombres) };
    const previo = await tx.sincronizacionRechazo.findFirst({ where: { tipo: 'VENTA', uuid: v.uuid }, select: { motivo: true } });
    if (previo) return { uuid: v.uuid, estado: 'RECHAZADA', motivo: previo.motivo };

    const val = await this.validarVenta(tx, lote.cajeroId, v, ahora);
    if (!val.ok) {
      await tx.sincronizacionRechazo.create({
        data: { tipo: 'VENTA', uuid: v.uuid, payload: v as unknown as Prisma.InputJsonValue, motivo: val.motivo, cajeroId: lote.cajeroId, dispositivo: lote.dispositivo ?? null, creadoEn: ahora },
      });
      return { uuid: v.uuid, estado: 'RECHAZADA', motivo: val.motivo };
    }
    const venta = await this.crearVenta(tx, { cajeroId: lote.cajeroId, turnoId: val.turnoId, v, hora: val.hora, relojDudoso: val.relojDudoso, diferencia: val.diferencia, diferenciaCentavos: val.diferenciaCentavos, ahora }, tras);
    return { uuid: v.uuid, estado: 'GUARDADA', venta: aVentaApi(venta, nombres) };
  }

  /** §8: turno del cajero y abierto, cliente, montos (recalculados con /shared) y precio vigente desde la apertura del turno. */
  private async validarVenta(tx: Tx, cajeroId: number, v: VentaSync, ahora: Date): Promise<Validacion> {
    const turno = await tx.turno.findUnique({ where: { id: v.turnoId } });
    if (!turno || turno.cajeroId !== cajeroId) return { ok: false, motivo: MENSAJES_SYNC.turnoAjeno };
    if (turno.estado !== 'ABIERTO') return { ok: false, motivo: MENSAJES_SYNC.turnoCerrado };
    if (v.clienteId !== null && !(await tx.cliente.findUnique({ where: { id: v.clienteId }, select: { id: true } }))) {
      return { ok: false, motivo: MENSAJES_SYNC.clienteNoEncontrado };
    }
    const problema = verificarVentaSync(v);
    if (problema) return { ok: false, motivo: problema };

    const precios = await this.compararPrecios(tx, v, turno.abiertoEn, ahora, true);
    if (!precios.ok) return precios;

    // El reloj nunca rechaza: si la hora cae fuera del turno, se ajusta al borde y queda marcada (L3).
    const { hora, relojDudoso } = this.horaDentro(v.creadaEnDispositivo, v.desfaseMs, turno.abiertoEn, ahora);
    return { ok: true, turnoId: turno.id, hora: hora.hora, relojDudoso: relojDudoso || hora.ajustada, diferencia: precios.diferencia, diferenciaCentavos: precios.diferenciaCentavos };
  }

  private horaDentro(creada: string, desfaseMs: number | null, desde: Date, ahora: Date) {
    const c = horaCorregida(creada, desfaseMs);
    const max = ahora.getTime() + TOLERANCIA_FUTURO_MS;
    let t = c.hora.getTime();
    let ajustada = false;
    if (t < desde.getTime()) [t, ajustada] = [desde.getTime(), true];
    else if (t > max) [t, ajustada] = [ahora.getTime(), true];
    return { hora: { hora: new Date(t), ajustada }, relojDudoso: c.relojDudoso };
  }

  /**
   * L8: el trío precio + vendaje + umbral debe haber estado vigente en algún momento desde la apertura del turno.
   * Diferencia en Bs = Σ panes pagados × (precio vigente hoy − precio del dispositivo).
   */
  private async compararPrecios(
    tx: Tx,
    v: VentaSync,
    abiertoEn: Date,
    ahora: Date,
    exigirVigencia: boolean,
  ): Promise<{ ok: false; motivo: string } | { ok: true; diferencia: boolean; diferenciaCentavos: number }> {
    let diferencia = false;
    let diferenciaCentavos = 0;
    for (const l of v.lineas) {
      const tipo: TipoPan | null = await tx.tipoPan.findUnique({ where: { id: l.tipoPanId } });
      if (!tipo) return { ok: false, motivo: MENSAJES_SYNC.tipoNoEncontrado };
      if (exigirVigencia) {
        const vigente = await tx.historialPrecio.findFirst({
          where: {
            tipoPanId: l.tipoPanId,
            precioCentavos: l.precioCentavos,
            vendajePorcentaje: l.vendajePorcentaje,
            umbralVendajeCentavos: l.umbralVendajeCentavos,
            vigenteDesde: { lte: ahora },
            OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: abiertoEn } }],
          },
          select: { id: true },
        });
        if (!vigente) return { ok: false, motivo: MENSAJES_SYNC.precioInvalido };
      }
      if (tipo.precioCentavos !== l.precioCentavos || tipo.vendajePorcentaje !== l.vendajePorcentaje || tipo.umbralVendajeCentavos !== l.umbralVendajeCentavos) {
        diferencia = true;
        diferenciaCentavos += l.panesPagados * (tipo.precioCentavos - l.precioCentavos);
      }
    }
    return { ok: true, diferencia, diferenciaCentavos };
  }

  private async crearVenta(
    tx: Tx,
    d: { cajeroId: number; turnoId: number; v: VentaSync; hora: Date; relojDudoso: boolean; diferencia: boolean; diferenciaCentavos: number; ahora: Date },
    tras: TrasCierre,
  ) {
    const fecha = fechaNegocio(d.hora);
    const trasCierre = await diaCerrado(tx, fecha);
    const venta = await tx.venta.create({
      data: {
        turnoId: d.turnoId,
        cajeroId: d.cajeroId,
        clienteId: d.v.clienteId,
        fechaNegocio: aFechaBd(fecha),
        creadaEn: d.hora,
        totalCentavos: d.v.totalCentavos,
        metodoPago: d.v.metodoPago,
        uuid: d.v.uuid,
        origen: d.v.sinConexion ? 'OFFLINE' : 'ONLINE',
        creadaEnDispositivo: new Date(d.v.creadaEnDispositivo),
        sincronizadaEn: d.ahora,
        diferenciaPrecio: d.diferencia,
        diferenciaPrecioCentavos: d.diferencia ? d.diferenciaCentavos : null,
        sincronizadaTrasCierre: trasCierre,
        relojDudoso: d.relojDudoso,
        lineas: {
          create: d.v.lineas.map((l) => ({
            tipoPanId: l.tipoPanId,
            modo: l.modo,
            valorIngresado: l.valor,
            precioCentavosSnapshot: l.precioCentavos,
            vendajePorcentajeSnapshot: l.vendajePorcentaje,
            umbralVendajeSnapshot: l.umbralVendajeCentavos,
            panesPagados: l.panesPagados,
            panesVendaje: l.panesVendaje,
            panesEntregados: l.panesEntregados,
            montoCentavos: l.montoCentavos,
          })),
        },
      },
      include: INCLUIR_VENTA,
    });
    if (trasCierre) {
      const t = tras.get(fecha) ?? { ventas: 0, montoCentavos: 0, carros: 0 };
      t.ventas += 1;
      t.montoCentavos += d.v.totalCentavos;
      tras.set(fecha, t);
    }
    return venta;
  }

  // ─── Carros ───

  async carros(usuario: UsuarioSesion, lote: LoteCarros): Promise<ResultadoSyncCarro[]> {
    await this.exigirPermiso(usuario, lote.cajeroId);
    const ahora = this.reloj.ahora();
    // El número del día se asigna en el orden en que se crearon en el dispositivo (§8).
    const ordenados = lote.carros
      .map((c, i) => ({ c, i, ...horaCarro(c, ahora) }))
      .sort((a, b) => a.hora.getTime() - b.hora.getTime() || a.i - b.i);
    const resultados = await this.prisma.$transaction(
      async (tx) => {
        const tras: TrasCierre = new Map();
        const porUuid = new Map<string, ResultadoSyncCarro>();
        for (const o of ordenados) porUuid.set(o.c.uuid, await this.unCarro(tx, lote, o.c, o.hora, o.relojDudoso, ahora, tras));
        await this.auditarTrasCierre(tx, lote.cajeroId, tras, ahora);
        return porUuid;
      },
      { timeout: 30_000 },
    );
    return lote.carros.map((c) => resultados.get(c.uuid)!);
  }

  private async unCarro(tx: Tx, lote: LoteCarros, c: CarroSync, hora: Date, relojDudoso: boolean, ahora: Date, tras: TrasCierre): Promise<ResultadoSyncCarro> {
    const existente = await tx.carro.findUnique({ where: { uuid: c.uuid }, include: INCLUIR_CARRO });
    if (existente) return { uuid: c.uuid, estado: 'YA_EXISTIA', carro: aCarroApi(existente) };
    const previo = await tx.sincronizacionRechazo.findFirst({ where: { tipo: 'CARRO', uuid: c.uuid }, select: { motivo: true } });
    if (previo) return { uuid: c.uuid, estado: 'RECHAZADA', motivo: previo.motivo };

    if (!(await tx.tipoPan.findUnique({ where: { id: c.tipoPanId }, select: { id: true } }))) {
      await tx.sincronizacionRechazo.create({
        data: { tipo: 'CARRO', uuid: c.uuid, payload: c as unknown as Prisma.InputJsonValue, motivo: MENSAJES_SYNC.tipoNoEncontrado, cajeroId: lote.cajeroId, dispositivo: lote.dispositivo ?? null, creadoEn: ahora },
      });
      return { uuid: c.uuid, estado: 'RECHAZADA', motivo: MENSAJES_SYNC.tipoNoEncontrado };
    }

    const fecha = fechaNegocio(hora);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CANDADO_CARROS}::int, ${Number(fecha.replace(/-/g, ''))}::int)`;
    const trasCierre = await diaCerrado(tx, fecha);
    const ultimo = await tx.carro.findFirst({ where: { fechaNegocio: aFechaBd(fecha) }, orderBy: { numeroDelDia: 'desc' }, select: { numeroDelDia: true } });
    const carro = await tx.carro.create({
      data: {
        fechaNegocio: aFechaBd(fecha),
        numeroDelDia: (ultimo?.numeroDelDia ?? 0) + 1,
        tipoPanId: c.tipoPanId,
        latasCompletas: c.latasCompletas,
        panesPorLata: c.panesPorLata,
        panesUltimaLata: c.panesUltimaLata,
        totalPanes: calcularTotalCarro(c),
        registradoPorId: lote.cajeroId,
        registradoEn: hora,
        uuid: c.uuid,
        creadoEnDispositivo: new Date(c.creadoEnDispositivo),
        sincronizadoEn: ahora,
        sincronizadoTrasCierre: trasCierre,
        relojDudoso,
      },
      include: INCLUIR_CARRO,
    });
    if (trasCierre) {
      const t = tras.get(fecha) ?? { ventas: 0, montoCentavos: 0, carros: 0 };
      t.carros += 1;
      tras.set(fecha, t);
    }
    return { uuid: c.uuid, estado: 'GUARDADA', carro: aCarroApi(carro) };
  }

  // ─── Admin → Sincronización ───

  async listarAdmin(): Promise<ListaSyncAdminApi> {
    const [rechazos, marcadas, pendientes] = await Promise.all([
      this.prisma.sincronizacionRechazo.findMany({ include: { cajero: { select: { nombre: true } } }, orderBy: [{ resuelto: 'asc' }, { creadoEn: 'desc' }], take: 200 }),
      this.prisma.venta.findMany({
        where: { OR: [{ diferenciaPrecio: true }, { relojDudoso: true }, { sincronizadaTrasCierre: true }] },
        include: { cajero: { select: { nombre: true } } },
        orderBy: { creadaEn: 'desc' },
        take: 200,
      }),
      this.prisma.sincronizacionRechazo.count({ where: { resuelto: false } }),
    ]);
    const lista: RechazoSyncApi[] = [];
    for (const r of rechazos) {
      const abierto = r.tipo === 'VENTA' && !r.resuelto ? await this.prisma.turno.findFirst({ where: { cajeroId: r.cajeroId, estado: 'ABIERTO' }, select: { id: true } }) : null;
      lista.push({
        id: r.id,
        tipo: r.tipo,
        uuid: r.uuid,
        motivo: r.motivo,
        cajeroId: r.cajeroId,
        cajeroNombre: r.cajero.nombre,
        dispositivo: r.dispositivo,
        creadoEn: r.creadoEn.toISOString(),
        resuelto: r.resuelto,
        resueltoEn: r.resueltoEn?.toISOString() ?? null,
        notaResolucion: r.notaResolucion,
        ventaId: r.ventaId,
        resumen: await this.resumenPayload(r.tipo, r.payload),
        turnoAbiertoId: abierto?.id ?? null,
      });
    }
    return {
      rechazos: lista,
      marcadas: marcadas.map((v) => ({
        id: v.id,
        fechaNegocio: v.fechaNegocio.toISOString().slice(0, 10),
        creadaEn: v.creadaEn.toISOString(),
        cajeroNombre: v.cajero.nombre,
        totalCentavos: v.totalCentavos,
        origen: v.origen,
        diferenciaPrecio: v.diferenciaPrecio,
        diferenciaPrecioCentavos: v.diferenciaPrecioCentavos,
        relojDudoso: v.relojDudoso,
        sincronizadaTrasCierre: v.sincronizadaTrasCierre,
      })),
      pendientes,
    };
  }

  async resolver(id: number, admin: UsuarioSesion, nota: string): Promise<{ ok: true }> {
    const r = await this.rechazoPendiente(id);
    await this.prisma.sincronizacionRechazo.update({ where: { id: r.id }, data: { resuelto: true, resueltoPorId: admin.id, resueltoEn: this.reloj.ahora(), notaResolucion: nota } });
    return { ok: true };
  }

  /** L4: registra la venta rechazada en el turno abierto del mismo cajero o en un turno de ajuste, con nota. */
  async registrar(id: number, admin: UsuarioSesion, d: RegistrarRechazoEntrada): Promise<{ ok: true; ventaId: number }> {
    const r = await this.rechazoPendiente(id);
    if (r.tipo !== 'VENTA') throw new ConflictException(MENSAJES_SYNC_ADMIN.soloVentas);
    const v = VentaSyncSchema.parse(r.payload);
    const problema = verificarVentaSync(v);
    if (problema) throw new ConflictException(problema);
    const ahora = this.reloj.ahora();

    return this.prisma.$transaction(
      async (tx) => {
        await this.turnos.bloquearCajero(tx, r.cajeroId);
        const corregida = horaCorregida(v.creadaEnDispositivo, v.desfaseMs);
        const hora = corregida.hora.getTime() > ahora.getTime() + TOLERANCIA_FUTURO_MS ? ahora : corregida.hora;
        let turnoId: number;
        if (d.destino === 'TURNO_ABIERTO') {
          const abierto = await tx.turno.findFirst({ where: { cajeroId: r.cajeroId, estado: 'ABIERTO' }, select: { id: true } });
          if (!abierto) throw new ConflictException(MENSAJES_SYNC_ADMIN.sinTurnoAbierto);
          turnoId = abierto.id;
        } else {
          // Turno de ajuste: ya cerrado y cuadrado; no genera TURNO_CERRADO ni DESCUADRE.
          const efectivo = v.metodoPago === 'EFECTIVO' ? v.totalCentavos : 0;
          const ajuste = await tx.turno.create({
            data: {
              cajeroId: r.cajeroId,
              estado: 'CERRADO',
              esAjuste: true,
              abiertoEn: hora,
              cerradoEn: hora,
              efectivoInicialCentavos: 0,
              efectivoEsperadoCentavos: efectivo,
              efectivoContadoCentavos: efectivo,
              diferenciaCentavos: 0,
              observacionCierre: `Turno de ajuste (Admin → Sincronización): ${d.nota}`,
            },
            select: { id: true },
          });
          turnoId = ajuste.id;
        }
        const precios = await this.compararPrecios(tx, v, hora, ahora, false);
        if (!precios.ok) throw new ConflictException(precios.motivo);
        const tras: TrasCierre = new Map();
        const venta = await this.crearVenta(
          tx,
          { cajeroId: r.cajeroId, turnoId, v, hora, relojDudoso: corregida.relojDudoso, diferencia: precios.diferencia, diferenciaCentavos: precios.diferenciaCentavos, ahora },
          tras,
        );
        await this.auditarTrasCierre(tx, r.cajeroId, tras, ahora);
        await tx.sincronizacionRechazo.update({
          where: { id: r.id },
          data: { resuelto: true, resueltoPorId: admin.id, resueltoEn: ahora, notaResolucion: d.nota, ventaId: venta.id },
        });
        return { ok: true as const, ventaId: venta.id };
      },
      { timeout: 30_000 },
    );
  }

  // ─── Apoyo ───

  private async exigirPermiso(usuario: UsuarioSesion, cajeroId: number): Promise<void> {
    if (usuario.rol !== 'ADMIN' && usuario.id !== cajeroId) throw new ForbiddenException(MENSAJES_SYNC.otroCajero);
    // Un cajero desactivado igual puede tener ventas pendientes: las sincroniza un admin (§7).
    const cajero = await this.prisma.usuario.findUnique({ where: { id: cajeroId }, select: { id: true } });
    if (!cajero) throw new NotFoundException(MENSAJES_SYNC_ADMIN.cajeroNoEncontrado);
  }

  private async rechazoPendiente(id: number) {
    const r = Number.isInteger(id) && id > 0 ? await this.prisma.sincronizacionRechazo.findUnique({ where: { id } }) : null;
    if (!r) throw new NotFoundException(MENSAJES_SYNC_ADMIN.noEncontrado);
    if (r.resuelto) throw new ConflictException(MENSAJES_SYNC_ADMIN.yaResuelto);
    return r;
  }

  /** §8: una AUDITORIA `VENTAS_TRAS_CIERRE` por fecha (cantidad y monto; los carros también, L6). */
  private async auditarTrasCierre(tx: Tx, cajeroId: number, tras: TrasCierre, ahora: Date): Promise<void> {
    for (const [fecha, t] of tras) {
      await eventoAuditoria(
        tx,
        'VENTAS_TRAS_CIERRE',
        { usuarioId: cajeroId },
        { fecha: formatearFecha(fecha), ventas: t.ventas, carros: t.carros, montoBs: formatearBs(t.montoCentavos) },
        ahora,
      );
    }
  }

  private async resumenPayload(tipo: 'VENTA' | 'CARRO', payload: Prisma.JsonValue): Promise<RechazoSyncApi['resumen']> {
    const p = (payload ?? {}) as Record<string, unknown>;
    if (tipo === 'VENTA') {
      const lineas = Array.isArray(p.lineas) ? (p.lineas as { tipoPanId: number; panesEntregados: number }[]) : [];
      const nombres = await nombresDeTipos(this.prisma);
      return {
        hora: typeof p.creadaEnDispositivo === 'string' ? p.creadaEnDispositivo : null,
        totalCentavos: typeof p.totalCentavos === 'number' ? p.totalCentavos : null,
        metodoPago: p.metodoPago === 'EFECTIVO' || p.metodoPago === 'QR' ? p.metodoPago : null,
        detalle: lineas.map((l) => `${nombres.get(l.tipoPanId) ?? `Tipo #${l.tipoPanId}`}: ${l.panesEntregados} panes`).join(' · '),
      };
    }
    return {
      hora: typeof p.creadoEnDispositivo === 'string' ? p.creadoEnDispositivo : null,
      totalCentavos: null,
      metodoPago: null,
      detalle: `Carro: ${String(p.latasCompletas ?? '?')} latas × ${String(p.panesPorLata ?? '?')} + ${String(p.panesUltimaLata ?? 0)}`,
    };
  }
}

/** Hora real de un carro (L2/L3); una hora "del futuro" se lleva a la del servidor y queda dudosa. */
function horaCarro(c: CarroSync, ahora: Date): { hora: Date; relojDudoso: boolean } {
  const h = horaCorregida(c.creadoEnDispositivo, c.desfaseMs);
  if (h.hora.getTime() > ahora.getTime() + TOLERANCIA_FUTURO_MS) return { hora: ahora, relojDudoso: true };
  return h;
}

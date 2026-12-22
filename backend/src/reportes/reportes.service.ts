import { Injectable, NotFoundException } from '@nestjs/common';
import {
  fechaNegocio,
  inicioDelDiaNegocio,
  inicioDelDiaSiguienteNegocio,
  TIPOS_REPORTE,
  TITULOS_REPORTE,
  totalizarVentas,
  formatearFecha,
  type FiltroVentas,
  type FilaReporte,
  type ReporteApi,
  type ResumenDiaApi,
  type SeccionReporte,
  type TipoReporte,
  type VentaApi,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Reloj } from '../comun/reloj';
import { VentasService } from '../ventas/ventas.service';

type Rango = { desde: string; hasta: string };
const aFechaBd = (f: string) => new Date(`${f}T00:00:00.000Z`);
const nombreCorto = (n: string) => {
  const s = n.replace(/^pan\s+/i, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Columnas de dinero que todo reporte con montos incluye: así Efectivo + QR = Total se puede verificar. */
const COLS_DINERO = [
  { clave: 'efectivo', titulo: 'Efectivo', tipo: 'dinero' },
  { clave: 'qr', titulo: 'QR', tipo: 'dinero' },
  { clave: 'total', titulo: 'Total', tipo: 'dinero' },
] as const;

interface Acumulado {
  ventas: number;
  efectivo: number;
  qr: number;
  total: number;
}
const nuevoAcumulado = (): Acumulado => ({ ventas: 0, efectivo: 0, qr: 0, total: 0 });
function acumular(a: Acumulado, v: Pick<VentaApi, 'metodoPago' | 'totalCentavos'>, contarVenta = true): void {
  if (contarVenta) a.ventas++;
  a.total += v.totalCentavos;
  if (v.metodoPago === 'EFECTIVO') a.efectivo += v.totalCentavos;
  else a.qr += v.totalCentavos;
}
function sumar(filas: FilaReporte[], claves: string[], base: FilaReporte): FilaReporte {
  const t: FilaReporte = { ...base };
  for (const k of claves) t[k] = filas.reduce((s, f) => s + (Number(f[k]) || 0), 0);
  return t;
}

@Injectable()
export class ReportesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ventas: VentasService,
    private readonly reloj: Reloj,
  ) {}

  esTipo(t: string): t is TipoReporte {
    return (TIPOS_REPORTE as readonly string[]).includes(t);
  }

  async generar(tipo: string, filtro: FiltroVentas): Promise<ReporteApi> {
    if (!this.esTipo(tipo)) throw new NotFoundException('Reporte no encontrado');
    const hoy = fechaNegocio(this.reloj.ahora());
    const rango: Rango = { desde: filtro.desde ?? hoy, hasta: filtro.hasta ?? filtro.desde ?? hoy };
    const f: FiltroVentas = { ...filtro, ...rango };

    const secciones = await this.secciones(tipo, f, rango);
    return {
      tipo,
      titulo: TITULOS_REPORTE[tipo],
      desde: rango.desde,
      hasta: rango.hasta,
      generadoEn: this.reloj.ahora().toISOString(),
      filtros: await this.describirFiltros(tipo, f),
      secciones,
    };
  }

  /** Inicio del admin: totales del día (ventas válidas) y anulaciones pendientes. */
  async resumenDia(fecha?: string): Promise<ResumenDiaApi> {
    const dia = fecha ?? fechaNegocio(this.reloj.ahora());
    const t = totalizarVentas(await this.ventas.buscar({ desde: dia, hasta: dia, estado: 'VALIDA' }));
    return {
      fecha: dia,
      ventas: t.ventas,
      totalCentavos: t.totalCentavos,
      efectivoCentavos: t.efectivoCentavos,
      qrCentavos: t.qrCentavos,
      anulacionesPendientes: await this.prisma.solicitudAnulacion.count({ where: { estado: 'PENDIENTE' } }),
    };
  }

  private validas(f: FiltroVentas): Promise<VentaApi[]> {
    // En los reportes las anuladas se excluyen (salvo el de anulaciones): el filtro "estado" no aplica.
    return this.ventas.buscar({ ...f, estado: 'VALIDA' });
  }

  private async secciones(tipo: TipoReporte, f: FiltroVentas, rango: Rango): Promise<SeccionReporte[]> {
    switch (tipo) {
      case 'ventas-por-dia':
        return [this.porDia(await this.validas(f))];
      case 'ventas-por-tipo':
        return [this.porTipo(await this.validas(f))];
      case 'por-metodo-pago':
        return this.porMetodo(await this.validas(f));
      case 'por-cliente':
        return [this.porCliente(await this.validas(f))];
      case 'por-cajero':
        return this.porCajero(await this.validas(f), f, rango);
      case 'produccion':
        return [await this.produccion(f, rango)];
      case 'anulaciones':
        return [await this.anulaciones(f)];
    }
  }

  private porDia(ventas: VentaApi[]): SeccionReporte {
    const dias = new Map<string, Acumulado>();
    for (const v of ventas) {
      const a = dias.get(v.fechaNegocio) ?? nuevoAcumulado();
      acumular(a, v);
      dias.set(v.fechaNegocio, a);
    }
    const filas = [...dias.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([fecha, a]) => ({ fecha, ventas: a.ventas, efectivo: a.efectivo, qr: a.qr, total: a.total }));
    return {
      titulo: 'Ventas por día',
      columnas: [{ clave: 'fecha', titulo: 'Fecha', tipo: 'fecha' }, { clave: 'ventas', titulo: 'N.º de ventas', tipo: 'entero' }, ...COLS_DINERO],
      filas,
      totales: sumar(filas, ['ventas', 'efectivo', 'qr', 'total'], { fecha: 'Total' }),
    };
  }

  private porTipo(ventas: VentaApi[]): SeccionReporte {
    const tipos = new Map<number, FilaReporte & { pagados: number; vendaje: number; entregados: number; efectivo: number; qr: number; total: number }>();
    for (const v of ventas) {
      for (const l of v.lineas) {
        const t = tipos.get(l.tipoPanId) ?? { tipo: nombreCorto(l.tipoPanNombre), pagados: 0, vendaje: 0, entregados: 0, efectivo: 0, qr: 0, total: 0 };
        t.pagados += l.panesPagados;
        t.vendaje += l.panesVendaje;
        t.entregados += l.panesEntregados;
        t.total += l.montoCentavos;
        if (v.metodoPago === 'EFECTIVO') t.efectivo += l.montoCentavos;
        else t.qr += l.montoCentavos;
        tipos.set(l.tipoPanId, t);
      }
    }
    const filas = [...tipos.entries()].sort(([a], [b]) => a - b).map(([, t]) => t);
    return {
      titulo: 'Ventas por tipo de pan',
      columnas: [
        { clave: 'tipo', titulo: 'Tipo de pan', tipo: 'texto' },
        { clave: 'pagados', titulo: 'Panes pagados', tipo: 'entero' },
        { clave: 'vendaje', titulo: 'Panes de vendaje', tipo: 'entero' },
        { clave: 'entregados', titulo: 'Panes entregados', tipo: 'entero' },
        ...COLS_DINERO,
      ],
      filas,
      totales: sumar(filas, ['pagados', 'vendaje', 'entregados', 'efectivo', 'qr', 'total'], { tipo: 'Total' }),
    };
  }

  private porMetodo(ventas: VentaApi[]): SeccionReporte[] {
    const resumen = (['EFECTIVO', 'QR'] as const).map((m) => {
      const a = nuevoAcumulado();
      ventas.filter((v) => v.metodoPago === m).forEach((v) => acumular(a, v));
      return { metodo: m === 'EFECTIVO' ? 'Efectivo' : 'QR', ventas: a.ventas, efectivo: a.efectivo, qr: a.qr, total: a.total };
    });
    const detalle = [...ventas]
      .sort((a, b) => a.creadaEn.localeCompare(b.creadaEn) || a.id - b.id)
      .map((v) => ({
        fechaHora: v.creadaEn,
        venta: v.id,
        cliente: v.clienteNombre ?? 'Sin cliente',
        cajero: v.cajeroNombre,
        metodo: v.metodoPago === 'EFECTIVO' ? 'Efectivo' : 'QR',
        efectivo: v.metodoPago === 'EFECTIVO' ? v.totalCentavos : 0,
        qr: v.metodoPago === 'QR' ? v.totalCentavos : 0,
        total: v.totalCentavos,
      }));
    return [
      {
        titulo: 'Totales por método',
        columnas: [{ clave: 'metodo', titulo: 'Método', tipo: 'texto' }, { clave: 'ventas', titulo: 'N.º de ventas', tipo: 'entero' }, ...COLS_DINERO],
        filas: resumen,
        totales: sumar(resumen, ['ventas', 'efectivo', 'qr', 'total'], { metodo: 'Total' }),
      },
      {
        titulo: 'Detalle: quién pagó',
        columnas: [
          { clave: 'fechaHora', titulo: 'Fecha y hora', tipo: 'fechaHora' },
          { clave: 'venta', titulo: 'Venta N.º', tipo: 'entero' },
          { clave: 'cliente', titulo: 'Cliente', tipo: 'texto' },
          { clave: 'cajero', titulo: 'Cajero', tipo: 'texto' },
          { clave: 'metodo', titulo: 'Método', tipo: 'texto' },
          ...COLS_DINERO,
        ],
        filas: detalle,
        totales: sumar(detalle, ['efectivo', 'qr', 'total'], { fechaHora: 'Total' }),
      },
    ];
  }

  private porCliente(ventas: VentaApi[]): SeccionReporte {
    const clientes = new Map<number, Acumulado & { cliente: string; ultima: string }>();
    for (const v of ventas) {
      if (v.clienteId === null) continue;
      const c = clientes.get(v.clienteId) ?? { ...nuevoAcumulado(), cliente: v.clienteNombre ?? '', ultima: v.creadaEn };
      acumular(c, v);
      if (v.creadaEn > c.ultima) c.ultima = v.creadaEn;
      clientes.set(v.clienteId, c);
    }
    const filas = [...clientes.values()]
      .sort((a, b) => b.total - a.total || b.ventas - a.ventas || a.cliente.localeCompare(b.cliente))
      .map((c, i) => ({ puesto: i + 1, cliente: c.cliente, compras: c.ventas, efectivo: c.efectivo, qr: c.qr, total: c.total, ultimaVisita: c.ultima }));
    return {
      titulo: 'Ranking de clientes (por monto)',
      columnas: [
        { clave: 'puesto', titulo: 'N.º', tipo: 'entero' },
        { clave: 'cliente', titulo: 'Cliente', tipo: 'texto' },
        { clave: 'compras', titulo: 'Compras', tipo: 'entero' },
        ...COLS_DINERO,
        { clave: 'ultimaVisita', titulo: 'Última visita', tipo: 'fechaHora' },
      ],
      filas,
      totales: sumar(filas, ['compras', 'efectivo', 'qr', 'total'], { puesto: null, cliente: 'Total', ultimaVisita: null }),
    };
  }

  private async porCajero(ventas: VentaApi[], f: FiltroVentas, rango: Rango): Promise<SeccionReporte[]> {
    const turnos = await this.prisma.turno.findMany({
      where: {
        abiertoEn: { gte: inicioDelDiaNegocio(rango.desde), lt: inicioDelDiaSiguienteNegocio(rango.hasta) },
        ...(f.cajeroId !== undefined && { cajeroId: f.cajeroId }),
      },
      include: { cajero: { select: { nombre: true } } },
      orderBy: [{ abiertoEn: 'asc' }, { id: 'asc' }],
    });
    const filasTurnos = turnos.map((t) => ({
      cajero: t.cajero.nombre,
      apertura: t.abiertoEn.toISOString(),
      cierre: t.cerradoEn ? t.cerradoEn.toISOString() : null,
      inicial: t.efectivoInicialCentavos,
      esperado: t.efectivoEsperadoCentavos,
      contado: t.efectivoContadoCentavos,
      diferencia: t.diferenciaCentavos,
    }));

    const cajeros = new Map<string, Acumulado>();
    for (const v of ventas) {
      const a = cajeros.get(v.cajeroNombre) ?? nuevoAcumulado();
      acumular(a, v);
      cajeros.set(v.cajeroNombre, a);
    }
    const filasCajeros = [...cajeros.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([cajero, a]) => ({ cajero, ventas: a.ventas, efectivo: a.efectivo, qr: a.qr, total: a.total }));

    return [
      {
        titulo: 'Turnos y arqueo',
        columnas: [
          { clave: 'cajero', titulo: 'Cajero', tipo: 'texto' },
          { clave: 'apertura', titulo: 'Apertura', tipo: 'fechaHora' },
          { clave: 'cierre', titulo: 'Cierre', tipo: 'fechaHora' },
          { clave: 'inicial', titulo: 'Efectivo inicial', tipo: 'dinero' },
          { clave: 'esperado', titulo: 'Esperado', tipo: 'dinero' },
          { clave: 'contado', titulo: 'Contado', tipo: 'dinero' },
          { clave: 'diferencia', titulo: 'Diferencia', tipo: 'dinero' },
        ],
        filas: filasTurnos,
        totales: sumar(filasTurnos, ['diferencia'], { cajero: 'Total diferencias', apertura: null, cierre: null, inicial: null, esperado: null, contado: null }),
      },
      {
        titulo: 'Ventas por cajero',
        columnas: [{ clave: 'cajero', titulo: 'Cajero', tipo: 'texto' }, { clave: 'ventas', titulo: 'N.º de ventas', tipo: 'entero' }, ...COLS_DINERO],
        filas: filasCajeros,
        totales: sumar(filasCajeros, ['ventas', 'efectivo', 'qr', 'total'], { cajero: 'Total' }),
      },
    ];
  }

  /** Producción y sobrante por día y tipo. Entregado = ventas VÁLIDAS (solo aplica el filtro de tipo). */
  private async produccion(f: FiltroVentas, rango: Rango): Promise<SeccionReporte> {
    const [carros, ventas, tipos] = await Promise.all([
      this.prisma.carro.findMany({
        where: {
          fechaNegocio: { gte: aFechaBd(rango.desde), lte: aFechaBd(rango.hasta) },
          ...(f.tipoPanId !== undefined && { tipoPanId: f.tipoPanId }),
        },
        select: { fechaNegocio: true, tipoPanId: true, totalPanes: true },
      }),
      this.ventas.buscar({ desde: rango.desde, hasta: rango.hasta, estado: 'VALIDA', tipoPanId: f.tipoPanId }),
      this.prisma.tipoPan.findMany({ select: { id: true, nombre: true } }),
    ]);
    const nombre = new Map(tipos.map((t) => [t.id, nombreCorto(t.nombre)]));
    const filasMap = new Map<string, { fecha: string; tipoId: number; carros: number; producido: number; entregado: number }>();
    const fila = (fecha: string, tipoId: number) => {
      const k = `${fecha}|${tipoId}`;
      const r = filasMap.get(k) ?? { fecha, tipoId, carros: 0, producido: 0, entregado: 0 };
      filasMap.set(k, r);
      return r;
    };
    for (const c of carros) {
      const r = fila(c.fechaNegocio.toISOString().slice(0, 10), c.tipoPanId);
      r.carros++;
      r.producido += c.totalPanes;
    }
    for (const v of ventas) for (const l of v.lineas) fila(v.fechaNegocio, l.tipoPanId).entregado += l.panesEntregados;
    const filas = [...filasMap.values()]
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.tipoId - b.tipoId)
      .map((r) => ({ fecha: r.fecha, tipo: nombre.get(r.tipoId) ?? '', carros: r.carros, producido: r.producido, entregado: r.entregado, sobrante: r.producido - r.entregado }));
    return {
      titulo: 'Producción y sobrante',
      columnas: [
        { clave: 'fecha', titulo: 'Fecha', tipo: 'fecha' },
        { clave: 'tipo', titulo: 'Tipo de pan', tipo: 'texto' },
        { clave: 'carros', titulo: 'Carros', tipo: 'entero' },
        { clave: 'producido', titulo: 'Producido', tipo: 'entero' },
        { clave: 'entregado', titulo: 'Entregado', tipo: 'entero' },
        { clave: 'sobrante', titulo: 'Sobrante', tipo: 'entero' },
      ],
      filas,
      totales: sumar(filas, ['carros', 'producido', 'entregado', 'sobrante'], { fecha: 'Total', tipo: null }),
    };
  }

  private async anulaciones(f: FiltroVentas): Promise<SeccionReporte> {
    const ventas = await this.ventas.buscar({ ...f, estado: 'ANULADA' });
    const solicitudes = await this.prisma.solicitudAnulacion.findMany({
      where: { estado: 'APROBADA', ventaId: { in: ventas.map((v) => v.id) } },
      include: { solicitadaPor: { select: { nombre: true } }, resueltaPor: { select: { nombre: true } } },
    });
    const porVenta = new Map(solicitudes.map((s) => [s.ventaId, s]));
    const filas = [...ventas]
      .sort((a, b) => a.creadaEn.localeCompare(b.creadaEn) || a.id - b.id)
      .map((v) => {
        const s = porVenta.get(v.id);
        return {
          fechaHora: v.creadaEn,
          venta: v.id,
          cajero: v.cajeroNombre,
          cliente: v.clienteNombre ?? 'Sin cliente',
          efectivo: v.metodoPago === 'EFECTIVO' ? v.totalCentavos : 0,
          qr: v.metodoPago === 'QR' ? v.totalCentavos : 0,
          total: v.totalCentavos,
          motivo: s?.motivo ?? null,
          solicito: s?.solicitadaPor.nombre ?? null,
          aprobo: s?.resueltaPor?.nombre ?? null,
          aprobadaEn: s?.resueltaEn ? s.resueltaEn.toISOString() : null,
        };
      });
    return {
      titulo: 'Ventas anuladas',
      columnas: [
        { clave: 'fechaHora', titulo: 'Venta (fecha y hora)', tipo: 'fechaHora' },
        { clave: 'venta', titulo: 'N.º', tipo: 'entero' },
        { clave: 'cajero', titulo: 'Cajero', tipo: 'texto' },
        { clave: 'cliente', titulo: 'Cliente', tipo: 'texto' },
        ...COLS_DINERO,
        { clave: 'motivo', titulo: 'Motivo', tipo: 'texto' },
        { clave: 'solicito', titulo: 'Solicitó', tipo: 'texto' },
        { clave: 'aprobo', titulo: 'Aprobó', tipo: 'texto' },
        { clave: 'aprobadaEn', titulo: 'Aprobada', tipo: 'fechaHora' },
      ],
      filas,
      totales: sumar(filas, ['efectivo', 'qr', 'total'], { fechaHora: 'Total', venta: null, cajero: null, cliente: null, motivo: null, solicito: null, aprobo: null, aprobadaEn: null }),
    };
  }

  private async describirFiltros(tipo: TipoReporte, f: FiltroVentas): Promise<string[]> {
    const r: string[] = [];
    if (f.tipoPanId !== undefined) {
      const t = await this.prisma.tipoPan.findUnique({ where: { id: f.tipoPanId }, select: { nombre: true } });
      r.push(`Tipo de pan: ${t ? nombreCorto(t.nombre) : f.tipoPanId} (solo la parte de ese tipo)`);
    }
    if (tipo !== 'produccion') {
      if (f.metodoPago) r.push(`Método: ${f.metodoPago === 'EFECTIVO' ? 'Efectivo' : 'QR'}`);
      if (f.clienteId !== undefined) {
        const c = await this.prisma.cliente.findUnique({ where: { id: f.clienteId }, select: { nombre: true } });
        r.push(`Cliente: ${c?.nombre ?? f.clienteId}`);
      }
      if (f.cajeroId !== undefined) {
        const u = await this.prisma.usuario.findUnique({ where: { id: f.cajeroId }, select: { nombre: true } });
        r.push(`Cajero: ${u?.nombre ?? f.cajeroId}`);
      }
    }
    return r;
  }
}

/** "Del 01/12/2026 al 19/12/2026" */
export function textoRango(desde: string, hasta: string): string {
  return desde === hasta ? `Día ${formatearFecha(desde)}` : `Del ${formatearFecha(desde)} al ${formatearFecha(hasta)}`;
}


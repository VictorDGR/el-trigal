import { Injectable } from '@nestjs/common';
import {
  NEGOCIO_POR_DEFECTO,
  redondearDisponible,
  type DiaHorario,
  type FotoNegocioApi,
  type NegocioPublicoApi,
  type PanesPublicosApi,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Reloj } from '../comun/reloj';
import { CarrosService } from '../carros/carros.service';
import { activasPorTipo } from '../reservas/activas';

/**
 * Datos públicos de la portada (SPEC-010 §4–5). Solo lectura.
 * Privacidad (E6): nunca devuelve cifras exactas, ventas, montos ni datos de clientes.
 */
@Injectable()
export class PublicoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reloj: Reloj,
    private readonly carros: CarrosService,
  ) {}

  async negocio(): Promise<NegocioPublicoApi> {
    const [config, fotos] = await Promise.all([
      this.prisma.configuracionNegocio.findUnique({ where: { id: 1 } }),
      this.prisma.fotoNegocio.findMany({
        select: { id: true, categoria: true, tipoPanId: true, ancho: true, alto: true, textoAlternativo: true, version: true },
        orderBy: [{ categoria: 'asc' }, { orden: 'asc' }, { id: 'asc' }],
      }),
    ]);
    const c = config ?? NEGOCIO_POR_DEFECTO;
    return {
      heroTitulo: c.heroTitulo,
      heroDestacado: c.heroDestacado,
      heroSubtitulo: c.heroSubtitulo,
      historia: c.historia,
      direccion: c.direccion,
      enlaceMaps: c.enlaceMaps,
      whatsapp: c.whatsapp,
      franja: c.franja,
      horario: c.horario as unknown as DiaHorario[],
      fotos: fotos.map(
        (f): FotoNegocioApi => ({
          id: f.id,
          categoria: f.categoria,
          tipoPanId: f.tipoPanId,
          ancho: f.ancho,
          alto: f.alto,
          textoAlternativo: f.textoAlternativo,
          url: `/api/publico/fotos/${f.id}?v=${f.version}`,
        }),
      ),
    };
  }

  /** Tipos activos con precio, vendaje y el disponible redondeado hacia abajo a decenas. */
  async pan(): Promise<PanesPublicosApi> {
    const [tipos, stock] = await Promise.all([
      this.prisma.tipoPan.findMany({
        where: { activo: true },
        select: { id: true, nombre: true, precioCentavos: true, vendajePorcentaje: true, umbralVendajeCentavos: true },
        orderBy: { id: 'asc' },
      }),
      this.carros.stock(),
    ]);
    // SPEC-011: también se descuentan las reservas activas de hoy (nunca se devuelve cuántas hay).
    const activas = await activasPorTipo(this.prisma, stock.fecha);
    const queda = new Map(stock.tipos.map((t) => [t.tipoPanId, t.queda - (activas.get(t.tipoPanId) ?? 0)]));
    const ahora = this.reloj.ahora();
    ahora.setUTCSeconds(0, 0); // al minuto: no revela cuándo fue la última venta
    return {
      actualizadoEn: ahora.toISOString(),
      tipos: tipos.map((t) => ({ ...t, disponibleAprox: redondearDisponible(queda.get(t.id) ?? 0) })),
    };
  }
}

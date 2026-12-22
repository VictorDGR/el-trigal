import { Body, Controller, Get, NotFoundException, Param, Patch } from '@nestjs/common';
import { EditarTipoPanSchema, etiquetaVendaje, formatearBs, type EditarTipoPanEntrada, type TipoPanApi, type UsuarioSesion } from '@el-trigal/shared';
import { eventoAuditoria } from '../outbox/eventos';
import { Reloj } from '../comun/reloj';
import { ValidarCon } from '../comun/validar-con.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { Roles, UsuarioActual } from '../auth/decoradores';

const CAMPOS = {
  id: true,
  nombre: true,
  precioCentavos: true,
  vendajePorcentaje: true,
  umbralVendajeCentavos: true,
  panesPorLata: true,
} as const;

/** Catálogo de panes. Solo el admin edita (Constitución §4.2); las ventas guardadas no cambian (snapshots). */
@Controller('tipos-pan')
export class TiposPanController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reloj: Reloj,
  ) {}

  @Roles('CAJERO', 'ADMIN')
  @Get()
  listar(): Promise<TipoPanApi[]> {
    return this.prisma.tipoPan.findMany({
      where: { activo: true },
      select: CAMPOS,
      orderBy: { id: 'asc' },
    });
  }

  @Roles('ADMIN')
  @Patch(':id')
  async editar(
    @Param('id') idTexto: string,
    @Body(new ValidarCon(EditarTipoPanSchema)) d: EditarTipoPanEntrada,
    @UsuarioActual() admin: UsuarioSesion,
  ): Promise<TipoPanApi> {
    const id = Number(idTexto);
    const tipo = Number.isInteger(id) && id > 0 ? await this.prisma.tipoPan.findUnique({ where: { id } }) : null;
    if (!tipo) throw new NotFoundException('Tipo de pan no encontrado');
    return this.prisma.$transaction(async (tx) => {
      const nuevo = await tx.tipoPan.update({ where: { id }, data: d, select: CAMPOS });
      // SPEC-013: auditoría de precio y vendaje
      const ahora = this.reloj.ahora();
      // SPEC-015 §9: historial de precios (misma transacción), para validar ventas sincronizadas tarde.
      if (nuevo.precioCentavos !== tipo.precioCentavos || nuevo.vendajePorcentaje !== tipo.vendajePorcentaje || nuevo.umbralVendajeCentavos !== tipo.umbralVendajeCentavos) {
        await tx.historialPrecio.updateMany({ where: { tipoPanId: id, vigenteHasta: null }, data: { vigenteHasta: ahora } });
        await tx.historialPrecio.create({
          data: { tipoPanId: id, precioCentavos: nuevo.precioCentavos, vendajePorcentaje: nuevo.vendajePorcentaje, umbralVendajeCentavos: nuevo.umbralVendajeCentavos, vigenteDesde: ahora, cambiadoPorId: admin.id },
        });
      }
      if (nuevo.precioCentavos !== tipo.precioCentavos) {
        await eventoAuditoria(tx, 'PRECIO_CAMBIADO', { usuarioId: admin.id }, { tipoPan: tipo.nombre, antes: formatearBs(tipo.precioCentavos), despues: formatearBs(nuevo.precioCentavos) }, ahora);
      }
      if (nuevo.vendajePorcentaje !== tipo.vendajePorcentaje || nuevo.umbralVendajeCentavos !== tipo.umbralVendajeCentavos) {
        await eventoAuditoria(
          tx,
          'VENDAJE_CAMBIADO',
          { usuarioId: admin.id },
          { tipoPan: tipo.nombre, antes: etiquetaVendaje(tipo.vendajePorcentaje, tipo.umbralVendajeCentavos), despues: etiquetaVendaje(nuevo.vendajePorcentaje, nuevo.umbralVendajeCentavos) },
          ahora,
        );
      }
      return nuevo;
    });
  }
}

import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  FiltroFechaSchema,
  FiltroVentasSchema,
  type FiltroFecha,
  type FiltroVentas,
  type ReporteApi,
  type ResumenDiaApi,
} from '@el-trigal/shared';
import { ValidarCon } from '../comun/validar-con.pipe';
import { Roles } from '../auth/decoradores';
import { ReportesService } from './reportes.service';
import { reporteAExcel } from './exportar-excel';
import { reporteAPdf } from './exportar-pdf';

const nombreArchivo = (r: ReporteApi, ext: string) => `el-trigal_${r.tipo}_${r.desde}_${r.hasta}.${ext}`;

@Roles('ADMIN')
@Controller()
export class ReportesController {
  constructor(private readonly reportes: ReportesService) {}

  @Get('admin/resumen')
  resumen(@Query(new ValidarCon(FiltroFechaSchema)) f: FiltroFecha): Promise<ResumenDiaApi> {
    return this.reportes.resumenDia(f.fecha);
  }

  @Get('reportes/:tipo')
  json(@Param('tipo') tipo: string, @Query(new ValidarCon(FiltroVentasSchema)) f: FiltroVentas): Promise<ReporteApi> {
    return this.reportes.generar(tipo, f);
  }

  @Get('reportes/:tipo/excel')
  async excel(@Param('tipo') tipo: string, @Query(new ValidarCon(FiltroVentasSchema)) f: FiltroVentas, @Res() res: Response): Promise<void> {
    const r = await this.reportes.generar(tipo, f);
    const archivo = await reporteAExcel(r);
    res
      .set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${nombreArchivo(r, 'xlsx')}"`,
      })
      .send(archivo);
  }

  @Get('reportes/:tipo/pdf')
  async pdf(@Param('tipo') tipo: string, @Query(new ValidarCon(FiltroVentasSchema)) f: FiltroVentas, @Res() res: Response): Promise<void> {
    const r = await this.reportes.generar(tipo, f);
    const archivo = await reporteAPdf(r);
    res
      .set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${nombreArchivo(r, 'pdf')}"` })
      .send(archivo);
  }
}

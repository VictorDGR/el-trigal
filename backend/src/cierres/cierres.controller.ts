import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  CerrarDiaSchema,
  ReabrirDiaSchema,
  type CierreApi,
  type FilaCierreApi,
  type ResumenParcialApi,
  type UsuarioSesion,
} from '@el-trigal/shared';
import { Publico, Roles, UsuarioActual } from '../auth/decoradores';
import { ErrorValidacion, ValidarCon } from '../comun/validar-con.pipe';
import { definicionAPdf } from '../reportes/exportar-pdf';
import { CierresService } from './cierres.service';
import { definicionPdfCierre } from './definicion-pdf-cierre';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
function exigirFecha(f: string): string {
  if (!FECHA.test(f)) throw new ErrorValidacion('Fecha inválida');
  return f;
}

/** Admin → Cierres (SPEC-014 §8) y botones de SPEC-013 §5–§5.1. */
@Roles('ADMIN')
@Controller()
export class CierresController {
  constructor(private readonly cierres: CierresService) {}

  @Get('cierres')
  listar(): Promise<FilaCierreApi[]> {
    return this.cierres.listar();
  }

  @Get('cierres/estado-hoy')
  estadoHoy() {
    return this.cierres.estadoHoy();
  }

  @Get('cierres/:fecha')
  detalle(@Param('fecha') fecha: string) {
    return this.cierres.detalle(exigirFecha(fecha));
  }

  @Get('cierres/:fecha/pdf')
  async pdf(@Param('fecha') fecha: string, @Query('version') version: string | undefined, @Res() res: Response): Promise<void> {
    const c = await this.cierres.cierreParaPdf(exigirFecha(fecha), version ? Number(version) : undefined);
    const archivo = await definicionAPdf(definicionPdfCierre(c));
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="cierre-el-trigal-${c.fecha}-v${c.version}.pdf"` }).send(archivo);
  }

  @Post('admin/cierre-dia')
  @HttpCode(200)
  cerrar(@Body(new ValidarCon(CerrarDiaSchema)) d: { fecha: string; forzar: boolean }, @UsuarioActual() admin: UsuarioSesion): Promise<CierreApi> {
    return this.cierres.cerrar(d.fecha, { forzar: d.forzar, personaId: admin.id });
  }

  @Post('cierres/:fecha/reabrir')
  @HttpCode(200)
  reabrir(@Param('fecha') fecha: string, @Body(new ValidarCon(ReabrirDiaSchema)) d: { motivo: string }, @UsuarioActual() admin: UsuarioSesion): Promise<CierreApi> {
    return this.cierres.reabrir(exigirFecha(fecha), d.motivo, admin.id);
  }

  @Post('cierres/:fecha/reintentar-analisis')
  @HttpCode(200)
  reintentar(@Param('fecha') fecha: string): Promise<CierreApi> {
    return this.cierres.reintentarAnalisis(exigirFecha(fecha));
  }

  @Post('admin/resumen-parcial')
  @HttpCode(200)
  resumenParcial(@UsuarioActual() admin: UsuarioSesion): Promise<ResumenParcialApi> {
    return this.cierres.resumenParcial(admin.id);
  }

  @Get('admin/resumen-parcial')
  resumenes(@Query('fecha') fecha: string): Promise<ResumenParcialApi[]> {
    return this.cierres.resumenesDe(exigirFecha(fecha));
  }

  // ─── Callback de Make (modo CALLBACK, SPEC-016): públicos con secreto ───

  @Publico()
  @Post('cierres/:fecha/analisis')
  @HttpCode(200)
  callbackCierre(@Param('fecha') fecha: string, @Headers('x-trigal-secret') secreto: string | undefined, @Body() cuerpo: unknown) {
    return this.cierres.callbackCierre(exigirFecha(fecha), secreto, cuerpo);
  }

  @Publico()
  @Post('resumenes/:id/analisis')
  @HttpCode(200)
  callbackResumen(@Param('id') id: string, @Headers('x-trigal-secret') secreto: string | undefined, @Body() cuerpo: unknown) {
    return this.cierres.callbackResumen(Number(id), secreto, cuerpo);
  }
}

import { Body, Controller, Get, HttpCode, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  AbrirTurnoSchema,
  CerrarTurnoSchema,
  FiltroTurnosSchema,
  type AbrirTurnoEntrada,
  type CerrarTurnoEntrada,
  type FiltroTurnos,
  type ResultadoCierre,
  type ResumenTurno,
  type TurnoAdminApi,
  type TurnoApi,
  type UsuarioSesion,
} from '@el-trigal/shared';
import { ValidarCon } from '../comun/validar-con.pipe';
import { Roles, UsuarioActual } from '../auth/decoradores';
import { aTurnoApi, TurnosService } from './turnos.service';

@Controller('turnos')
export class TurnosController {
  constructor(private readonly turnos: TurnosService) {}

  @Roles('CAJERO')
  @Get('actual')
  async actual(@UsuarioActual() u: UsuarioSesion, @Res() res: Response): Promise<void> {
    const turno = await this.turnos.actual(u.id);
    // Se envía con res.json para que "sin turno" llegue como JSON null (Nest enviaría un cuerpo vacío).
    res.json(turno ? aTurnoApi(turno) : null);
  }

  @Roles('CAJERO')
  @Post('abrir')
  abrir(
    @UsuarioActual() u: UsuarioSesion,
    @Body(new ValidarCon(AbrirTurnoSchema)) datos: AbrirTurnoEntrada,
  ): Promise<TurnoApi> {
    return this.turnos.abrir(u.id, datos.efectivoInicialCentavos);
  }

  @Roles('CAJERO')
  @Get('actual/resumen')
  resumen(@UsuarioActual() u: UsuarioSesion): Promise<ResumenTurno & { turno: TurnoApi }> {
    return this.turnos.resumen(u.id);
  }

  @Roles('CAJERO')
  @Post('cerrar')
  @HttpCode(200)
  cerrar(
    @UsuarioActual() u: UsuarioSesion,
    @Body(new ValidarCon(CerrarTurnoSchema)) datos: CerrarTurnoEntrada,
  ): Promise<ResultadoCierre> {
    return this.turnos.cerrar(u.id, datos.efectivoContadoCentavos, datos.observacion);
  }

  @Roles('ADMIN')
  @Get()
  listar(@Query(new ValidarCon(FiltroTurnosSchema)) filtro: FiltroTurnos): Promise<TurnoAdminApi[]> {
    return this.turnos.listar(filtro);
  }
}

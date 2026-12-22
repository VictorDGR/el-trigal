import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import {
  CrearVentaSchema,
  FiltroVentasSchema,
  type FiltroVentas,
  type CrearVentaEntrada,
  type PrevisualizacionVenta,
  type UsuarioSesion,
  type VentaApi,
} from '@el-trigal/shared';
import { ValidarCon } from '../comun/validar-con.pipe';
import { Roles, UsuarioActual } from '../auth/decoradores';
import { VentasService } from './ventas.service';

@Controller('ventas')
export class VentasController {
  constructor(private readonly ventas: VentasService) {}

  @Roles('CAJERO')
  @Post('previsualizar')
  @HttpCode(200)
  previsualizar(@Body(new ValidarCon(CrearVentaSchema)) datos: CrearVentaEntrada): Promise<PrevisualizacionVenta> {
    return this.ventas.previsualizar(datos);
  }

  @Roles('CAJERO')
  @Post()
  crear(
    @UsuarioActual() u: UsuarioSesion,
    @Body(new ValidarCon(CrearVentaSchema)) datos: CrearVentaEntrada,
  ): Promise<VentaApi> {
    return this.ventas.crear(u.id, datos);
  }

  @Roles('CAJERO')
  @Get('turno-actual')
  turnoActual(@UsuarioActual() u: UsuarioSesion): Promise<VentaApi[]> {
    return this.ventas.delTurnoActual(u.id);
  }

  /** Ventas con filtros (admin). Sin rango: hoy en La Paz. `?fecha=` sigue funcionando. */
  @Roles('ADMIN')
  @Get()
  buscar(@Query(new ValidarCon(FiltroVentasSchema)) f: FiltroVentas): Promise<VentaApi[]> {
    return this.ventas.buscar(f);
  }
}

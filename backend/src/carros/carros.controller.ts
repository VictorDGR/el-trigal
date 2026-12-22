import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  CrearCarroSchema,
  EditarCarroSchema,
  FiltroFechaSchema,
  type CarroApi,
  type CrearCarroEntrada,
  type EditarCarroEntrada,
  type FiltroFecha,
  type StockApi,
  type UsuarioSesion,
} from '@el-trigal/shared';
import { ValidarCon } from '../comun/validar-con.pipe';
import { Roles, UsuarioActual } from '../auth/decoradores';
import { CarrosService } from './carros.service';

@Controller()
export class CarrosController {
  constructor(private readonly carros: CarrosService) {}

  @Roles('CAJERO', 'ADMIN')
  @Post('carros')
  crear(@UsuarioActual() u: UsuarioSesion, @Body(new ValidarCon(CrearCarroSchema)) d: CrearCarroEntrada): Promise<CarroApi> {
    return this.carros.crear(u.id, d);
  }

  @Roles('CAJERO', 'ADMIN')
  @Get('carros')
  listar(@Query(new ValidarCon(FiltroFechaSchema)) f: FiltroFecha): Promise<CarroApi[]> {
    return this.carros.listar(f.fecha);
  }

  @Roles('CAJERO', 'ADMIN')
  @Get('stock')
  stock(@Query(new ValidarCon(FiltroFechaSchema)) f: FiltroFecha): Promise<StockApi> {
    return this.carros.stock(f.fecha);
  }

  @Roles('ADMIN')
  @Patch('carros/:id')
  editar(@Param('id') id: string, @Body(new ValidarCon(EditarCarroSchema)) d: EditarCarroEntrada): Promise<CarroApi> {
    return this.carros.editar(Number(id), d);
  }

  @Roles('ADMIN')
  @Delete('carros/:id')
  eliminar(@Param('id') id: string): Promise<{ ok: true }> {
    return this.carros.eliminar(Number(id));
  }
}

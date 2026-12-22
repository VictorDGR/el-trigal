import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import {
  ConfiguracionReservasSchema,
  ConfirmarReservaSchema,
  CrearReservaSchema,
  RechazarReservaSchema,
  type ConfirmarReservaEntrada,
  type ListaReservasCajaApi,
  type ResumenReservasCajaApi,
  EstimarReservaSchema,
  type ConfiguracionReservas,
  type CrearReservaEntrada,
  type EstimarReservaEntrada,
  type OpcionesReservaApi,
  type ReservaApi,
  type UsuarioSesion,
} from '@el-trigal/shared';
import { Roles, UsuarioActual } from '../auth/decoradores';
import { ValidarCon } from '../comun/validar-con.pipe';
import { ReservasService } from './reservas.service';

/** Portal del cliente: reservas (SPEC-011 §7). */
@Roles('CLIENTE')
@Controller('portal/reservas')
export class PortalReservasController {
  constructor(private readonly reservas: ReservasService) {}

  @Get('opciones')
  opciones(@UsuarioActual() u: UsuarioSesion): Promise<OpcionesReservaApi> {
    return this.reservas.opciones(u.id);
  }

  @Post('estimar')
  @HttpCode(200)
  async estimar(@UsuarioActual() u: UsuarioSesion, @Body(new ValidarCon(EstimarReservaSchema)) d: EstimarReservaEntrada) {
    return (await this.reservas.estimar(u.id, d)).estimado;
  }

  @Post()
  crear(@UsuarioActual() u: UsuarioSesion, @Body(new ValidarCon(CrearReservaSchema)) d: CrearReservaEntrada): Promise<ReservaApi> {
    return this.reservas.crear(u.id, d);
  }

  @Get()
  mias(@UsuarioActual() u: UsuarioSesion, @Query('estado') estado: unknown): Promise<ReservaApi[]> {
    return this.reservas.mias(u.id, estado);
  }

  @Post(':id/cancelar')
  @HttpCode(200)
  cancelar(@UsuarioActual() u: UsuarioSesion, @Param('id') id: string): Promise<ReservaApi> {
    return this.reservas.cancelarCliente(u.id, Number(id));
  }
}

/** Admin: configuración y lista de reservas (SPEC-011 §7). */
@Roles('ADMIN')
@Controller('reservas')
export class ReservasAdminController {
  constructor(private readonly reservas: ReservasService) {}

  @Get('configuracion')
  async configuracion(): Promise<ConfiguracionReservas> {
    const { horario: _h, ...resto } = await this.reservas.configuracion();
    return resto;
  }

  @Put('configuracion')
  guardar(@Body(new ValidarCon(ConfiguracionReservasSchema)) d: ConfiguracionReservas, @UsuarioActual() u: UsuarioSesion): Promise<ConfiguracionReservas> {
    return this.reservas.guardarConfiguracion(d, u.id);
  }

  @Get()
  listar(@Query('fecha') fecha: unknown, @Query('estado') estado: unknown): Promise<ReservaApi[]> {
    return this.reservas.listar(fecha, estado);
  }
}

/** Caja: reservas en el mostrador (SPEC-012 §9). CAJERO con o sin turno y ADMIN (R11). */
@Roles('CAJERO', 'ADMIN')
@Controller('caja/reservas')
export class CajaReservasController {
  constructor(private readonly reservas: ReservasService) {}

  @Get('resumen')
  resumen(): Promise<ResumenReservasCajaApi> {
    return this.reservas.resumenCaja();
  }

  @Get()
  lista(@Query('vista') vista: unknown): Promise<ListaReservasCajaApi> {
    return this.reservas.listaCaja(vista);
  }

  @Post(':id/confirmar')
  @HttpCode(200)
  confirmar(@Param('id') id: string, @Body(new ValidarCon(ConfirmarReservaSchema)) d: ConfirmarReservaEntrada, @UsuarioActual() u: UsuarioSesion): Promise<ReservaApi> {
    return this.reservas.confirmar(Number(id), u.id, d);
  }

  @Post(':id/rechazar')
  @HttpCode(200)
  rechazar(@Param('id') id: string, @Body(new ValidarCon(RechazarReservaSchema)) d: { motivo: string }, @UsuarioActual() u: UsuarioSesion): Promise<ReservaApi> {
    return this.reservas.rechazar(Number(id), u.id, d.motivo);
  }

  @Post(':id/no-vino')
  @HttpCode(200)
  noVino(@Param('id') id: string, @UsuarioActual() u: UsuarioSesion): Promise<ReservaApi> {
    return this.reservas.noVino(Number(id), u.id);
  }
}

import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  AprobarVinculoSchema,
  CambiarCuentaPortalSchema,
  RechazarVinculoSchema,
  type AprobarVinculoEntrada,
  type CambiarCuentaPortalEntrada,
  type CuentaPortalApi,
  type RechazarVinculoEntrada,
  type SolicitudVinculoApi,
  type UsuarioSesion,
} from '@el-trigal/shared';
import { Roles, UsuarioActual } from '../auth/decoradores';
import { ValidarCon } from '../comun/validar-con.pipe';
import { VinculosService } from './vinculos.service';

@Roles('ADMIN')
@Controller()
export class VinculosController {
  constructor(private readonly vinculos: VinculosService) {}

  @Get('vinculos')
  listar(@Query('estado') estado: unknown): Promise<SolicitudVinculoApi[]> {
    return this.vinculos.listar(estado);
  }

  @Post('vinculos/:id/aprobar')
  @HttpCode(200)
  aprobar(
    @Param('id') id: string,
    @Body(new ValidarCon(AprobarVinculoSchema)) datos: AprobarVinculoEntrada,
    @UsuarioActual() admin: UsuarioSesion,
  ): Promise<{ ok: true }> {
    return this.vinculos.aprobar(Number(id), datos.clienteId, admin.id);
  }

  @Post('vinculos/:id/rechazar')
  @HttpCode(200)
  rechazar(
    @Param('id') id: string,
    @Body(new ValidarCon(RechazarVinculoSchema)) datos: RechazarVinculoEntrada,
    @UsuarioActual() admin: UsuarioSesion,
  ): Promise<{ ok: true }> {
    return this.vinculos.rechazar(Number(id), datos.comentario, admin.id);
  }

  @Get('cuentas-portal')
  cuentas(@Query('buscar') buscar: unknown): Promise<CuentaPortalApi[]> {
    return this.vinculos.cuentas(buscar);
  }

  @Patch('cuentas-portal/:usuarioId')
  cambiar(
    @Param('usuarioId') usuarioId: string,
    @Body(new ValidarCon(CambiarCuentaPortalSchema)) datos: CambiarCuentaPortalEntrada,
  ): Promise<{ ok: true }> {
    return this.vinculos.cambiarCuenta(Number(usuarioId), datos.activo);
  }
}

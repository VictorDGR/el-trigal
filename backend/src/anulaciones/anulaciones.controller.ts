import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  AnularVentaSchema,
  FiltroAnulacionesSchema,
  ResolverSolicitudSchema,
  SolicitarAnulacionSchema,
  type AnularVentaEntrada,
  type FiltroAnulaciones,
  type ResolverSolicitudEntrada,
  type SolicitarAnulacionEntrada,
  type SolicitudAnulacionApi,
  type UsuarioSesion,
} from '@el-trigal/shared';
import { ValidarCon } from '../comun/validar-con.pipe';
import { Roles, UsuarioActual } from '../auth/decoradores';
import { AnulacionesService } from './anulaciones.service';

@Controller()
export class AnulacionesController {
  constructor(private readonly anulaciones: AnulacionesService) {}

  @Roles('CAJERO')
  @Post('ventas/:id/solicitar-anulacion')
  solicitar(
    @UsuarioActual() u: UsuarioSesion,
    @Param('id') id: string,
    @Body(new ValidarCon(SolicitarAnulacionSchema)) d: SolicitarAnulacionEntrada,
  ): Promise<SolicitudAnulacionApi> {
    return this.anulaciones.solicitar(u.id, Number(id), d.motivo);
  }

  @Roles('ADMIN')
  @Post('ventas/:id/anular')
  @HttpCode(200)
  anular(
    @UsuarioActual() u: UsuarioSesion,
    @Param('id') id: string,
    @Body(new ValidarCon(AnularVentaSchema)) d: AnularVentaEntrada,
  ): Promise<SolicitudAnulacionApi> {
    return this.anulaciones.anularDirecto(u.id, Number(id), d.motivo);
  }

  @Roles('ADMIN')
  @Get('anulaciones')
  listar(@Query(new ValidarCon(FiltroAnulacionesSchema)) f: FiltroAnulaciones): Promise<SolicitudAnulacionApi[]> {
    return this.anulaciones.listar(f.estado);
  }

  @Roles('ADMIN')
  @Post('anulaciones/:id/aprobar')
  @HttpCode(200)
  aprobar(
    @UsuarioActual() u: UsuarioSesion,
    @Param('id') id: string,
    @Body(new ValidarCon(ResolverSolicitudSchema)) d: ResolverSolicitudEntrada,
  ): Promise<SolicitudAnulacionApi> {
    return this.anulaciones.aprobar(u.id, Number(id), d.comentario);
  }

  @Roles('ADMIN')
  @Post('anulaciones/:id/rechazar')
  @HttpCode(200)
  rechazar(
    @UsuarioActual() u: UsuarioSesion,
    @Param('id') id: string,
    @Body(new ValidarCon(ResolverSolicitudSchema)) d: ResolverSolicitudEntrada,
  ): Promise<SolicitudAnulacionApi> {
    return this.anulaciones.rechazar(u.id, Number(id), d.comentario);
  }
}

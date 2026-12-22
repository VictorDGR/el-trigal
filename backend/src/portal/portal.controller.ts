import { Body, Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import {
  PerfilClienteSchema,
  SolicitarVinculoSchema,
  type MiPerfilApi,
  type PerfilClienteApi,
  type PerfilClienteEntrada,
  type SolicitarVinculoEntrada,
  type UsuarioSesion,
} from '@el-trigal/shared';
import { Roles, UsuarioActual } from '../auth/decoradores';
import { ValidarCon } from '../comun/validar-con.pipe';
import { PortalService } from './portal.service';

@Roles('CLIENTE')
@Controller('portal')
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  @Get('perfil')
  perfil(@UsuarioActual() usuario: UsuarioSesion): Promise<MiPerfilApi> {
    return this.portal.miPerfil(usuario.id);
  }

  @Put('perfil')
  guardar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body(new ValidarCon(PerfilClienteSchema)) datos: PerfilClienteEntrada,
  ): Promise<PerfilClienteApi> {
    return this.portal.guardarPerfil(usuario.id, datos);
  }

  @Post('vinculo')
  @HttpCode(200)
  vinculo(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body(new ValidarCon(SolicitarVinculoSchema)) datos: SolicitarVinculoEntrada,
  ): Promise<MiPerfilApi['vinculo']> {
    return this.portal.solicitarVinculo(usuario.id, datos);
  }
}

import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  CambioPasswordAdminSchema,
  LoginAdminSchema,
  LoginPinSchema,
  type CajeroLogin,
  type CambioPasswordAdminEntrada,
  type LoginAdminEntrada,
  type LoginPinEntrada,
  type RespuestaLogin,
  type UsuarioSesion,
  type UsuarioYo,
} from '@el-trigal/shared';
import { ValidarCon } from '../comun/validar-con.pipe';
import { AuthService } from './auth.service';
import { Publico, Roles, UsuarioActual } from './decoradores';
import { GoogleAuthService } from './google/google-auth.service';
import { COOKIE_OAUTH, cookieOauth, DURACION_ESTADO_SEGUNDOS, leerCookie } from './google/cookie';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly google: GoogleAuthService,
  ) {}

  @Publico()
  @Post('admin')
  @HttpCode(200)
  loginAdmin(@Body(new ValidarCon(LoginAdminSchema)) datos: LoginAdminEntrada): Promise<RespuestaLogin> {
    return this.auth.loginAdmin(datos);
  }

  @Publico()
  @Post('pin')
  @HttpCode(200)
  loginPin(@Body(new ValidarCon(LoginPinSchema)) datos: LoginPinEntrada): Promise<RespuestaLogin> {
    return this.auth.loginPin(datos);
  }

  @Publico()
  @Get('cajeros')
  cajeros(): Promise<CajeroLogin[]> {
    return this.auth.listarCajerosActivos();
  }

  @Get('yo')
  yo(@UsuarioActual() usuario: UsuarioSesion): Promise<UsuarioYo> {
    return this.auth.yo(usuario);
  }

  // ---- Google (SPEC-009 §4) ----

  @Publico()
  @Get('google/estado')
  googleEstado(): { disponible: boolean } {
    return this.google.disponible();
  }

  @Publico()
  @Get('google')
  async googleInicio(@Query('volver') volver: unknown, @Res() res: Response): Promise<void> {
    const inicio = await this.google.iniciarIngreso(volver);
    res.setHeader('Set-Cookie', cookieOauth(inicio.nonce, DURACION_ESTADO_SEGUNDOS, inicio.cookieSegura));
    res.redirect(302, inicio.url);
  }

  @Publico()
  @Get('google/callback')
  async googleCallback(
    @Query() consulta: Record<string, unknown>,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const resultado = await this.google.callback(consulta, leerCookie(req.headers.cookie, COOKIE_OAUTH));
    res.setHeader('Set-Cookie', cookieOauth('', 0, resultado.cookieSegura));
    res.redirect(302, resultado.url);
  }

  @Roles('ADMIN')
  @Post('google/vincular')
  @HttpCode(200)
  async googleVincular(@UsuarioActual() usuario: UsuarioSesion, @Res({ passthrough: true }) res: Response): Promise<{ url: string }> {
    const inicio = await this.google.iniciarVinculo(usuario.id);
    res.setHeader('Set-Cookie', cookieOauth(inicio.nonce, DURACION_ESTADO_SEGUNDOS, inicio.cookieSegura));
    return { url: inicio.url };
  }

  @Roles('ADMIN')
  @Delete('google/vincular')
  googleDesvincular(@UsuarioActual() usuario: UsuarioSesion): Promise<{ ok: true }> {
    return this.auth.desvincularGoogle(usuario.id);
  }

  @Roles('ADMIN')
  @Patch('admin/password')
  cambiarPassword(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body(new ValidarCon(CambioPasswordAdminSchema)) datos: CambioPasswordAdminEntrada,
  ): Promise<{ ok: true }> {
    return this.auth.cambiarPasswordAdmin(usuario.id, datos);
  }
}

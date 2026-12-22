import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ConfiguracionNegocioSchema, type ConfiguracionNegocioEntrada, type FotoNegocioApi, type UsuarioSesion } from '@el-trigal/shared';
import { Publico, Roles, UsuarioActual } from '../auth/decoradores';
import { ValidarCon } from '../comun/validar-con.pipe';
import { NegocioService } from './negocio.service';

/** Admin → Página del negocio (SPEC-010 §5). */
@Roles('ADMIN')
@Controller()
export class NegocioController {
  constructor(private readonly negocio: NegocioService) {}

  @Get('negocio')
  obtener() {
    return this.negocio.obtener();
  }

  @Put('negocio')
  guardar(@Body(new ValidarCon(ConfiguracionNegocioSchema)) d: ConfiguracionNegocioEntrada, @UsuarioActual() admin: UsuarioSesion) {
    return this.negocio.guardar(d, admin.id);
  }

  /** Cuerpo = bytes de la imagen ya optimizada (express.raw en configurar-app). */
  @Post('negocio/fotos')
  subir(@Req() req: Request, @Query() consulta: Record<string, unknown>, @UsuarioActual() admin: UsuarioSesion): Promise<FotoNegocioApi> {
    return this.negocio.subirFoto(req.body, consulta, admin.id);
  }

  @Patch('negocio/fotos/:id')
  editar(@Param('id') id: string, @Body() d: { textoAlternativo?: unknown; orden?: unknown }): Promise<FotoNegocioApi> {
    return this.negocio.editarFoto(Number(id), d ?? {});
  }

  @Delete('negocio/fotos/:id')
  borrar(@Param('id') id: string): Promise<{ ok: true }> {
    return this.negocio.borrarFoto(Number(id));
  }

  /** Pública: la imagen con caché larga (la URL lleva ?v=versión) y ETag. */
  @Publico()
  @Get('publico/fotos/:id')
  async foto(@Param('id') id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    const f = await this.negocio.bytes(Number(id));
    const etiqueta = `"${f.version}"`;
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('ETag', etiqueta);
    if (req.headers['if-none-match'] === etiqueta) {
      res.status(304).end();
      return;
    }
    res.setHeader('Content-Type', f.mime);
    res.send(f.datos);
  }
}

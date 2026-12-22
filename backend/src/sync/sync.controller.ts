import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  LoteCarrosSchema,
  LoteVentasSchema,
  RegistrarRechazoSchema,
  ResolverRechazoSchema,
  type CatalogoSyncApi,
  type ListaSyncAdminApi,
  type LoteCarros,
  type LoteVentas,
  type RegistrarRechazoEntrada,
  type ResolverRechazoEntrada,
  type ResultadoSyncCarro,
  type ResultadoSyncVenta,
  type UsuarioSesion,
} from '@el-trigal/shared';
import { Roles, UsuarioActual } from '../auth/decoradores';
import { ValidarCon } from '../comun/validar-con.pipe';
import { SyncService } from './sync.service';

/** SPEC-015 §10: la caja guarda primero en el dispositivo y sincroniza aquí (lotes de hasta 50). */
@Controller('sync')
@Roles('CAJERO', 'ADMIN')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Get('catalogo')
  catalogo(): Promise<CatalogoSyncApi> {
    return this.sync.catalogo();
  }

  @Post('ventas')
  @HttpCode(200)
  ventas(@UsuarioActual() u: UsuarioSesion, @Body(new ValidarCon(LoteVentasSchema)) lote: LoteVentas): Promise<ResultadoSyncVenta[]> {
    return this.sync.ventas(u, lote);
  }

  @Post('carros')
  @HttpCode(200)
  carros(@UsuarioActual() u: UsuarioSesion, @Body(new ValidarCon(LoteCarrosSchema)) lote: LoteCarros): Promise<ResultadoSyncCarro[]> {
    return this.sync.carros(u, lote);
  }
}

/** Admin → Sincronización: lo rechazado (nunca se borra) y las ventas marcadas. */
@Controller('admin/sync')
@Roles('ADMIN')
export class AdminSyncController {
  constructor(private readonly sync: SyncService) {}

  @Get('rechazos')
  listar(): Promise<ListaSyncAdminApi> {
    return this.sync.listarAdmin();
  }

  @Post('rechazos/:id/resolver')
  @HttpCode(200)
  resolver(@Param('id') id: string, @UsuarioActual() admin: UsuarioSesion, @Body(new ValidarCon(ResolverRechazoSchema)) d: ResolverRechazoEntrada): Promise<{ ok: true }> {
    return this.sync.resolver(Number(id), admin, d.nota);
  }

  @Post('rechazos/:id/registrar')
  @HttpCode(200)
  registrar(@Param('id') id: string, @UsuarioActual() admin: UsuarioSesion, @Body(new ValidarCon(RegistrarRechazoSchema)) d: RegistrarRechazoEntrada): Promise<{ ok: true; ventaId: number }> {
    return this.sync.registrar(Number(id), admin, d);
  }
}

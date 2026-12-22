import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ConfiguracionAutomatizacionSchema, type ConfiguracionAutomatizacion, type EnvioApi, type ListaEnviosApi, type ResultadoPruebaApi } from '@el-trigal/shared';
import { Roles } from '../auth/decoradores';
import { ValidarCon } from '../comun/validar-con.pipe';
import { OutboxService } from './outbox.service';

/** Admin → Automatización (SPEC-013 §6, §8). */
@Roles('ADMIN')
@Controller('admin')
export class OutboxController {
  constructor(private readonly outbox: OutboxService) {}

  @Get('envios')
  listar(@Query() f: Record<string, unknown>): Promise<ListaEnviosApi> {
    return this.outbox.listar(f);
  }

  @Post('envios/prueba')
  @HttpCode(200)
  prueba(): Promise<ResultadoPruebaApi> {
    return this.outbox.prueba();
  }

  @Post('envios/:id/reintentar')
  @HttpCode(200)
  reintentar(@Param('id') id: string): Promise<EnvioApi> {
    return this.outbox.reintentar(Number(id));
  }

  @Get('automatizacion')
  configuracion(): Promise<ConfiguracionAutomatizacion> {
    return this.outbox.configuracion();
  }

  @Patch('automatizacion')
  guardar(@Body(new ValidarCon(ConfiguracionAutomatizacionSchema)) d: ConfiguracionAutomatizacion): Promise<ConfiguracionAutomatizacion> {
    return this.outbox.guardarConfiguracion(d);
  }
}

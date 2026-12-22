import { Controller, Get } from '@nestjs/common';
import type { NegocioPublicoApi, PanesPublicosApi } from '@el-trigal/shared';
import { Publico } from '../auth/decoradores';
import { PublicoService } from './publico.service';

/** Endpoints públicos de solo lectura para la portada (SPEC-010 §5). */
@Publico()
@Controller('publico')
export class PublicoController {
  constructor(private readonly publico: PublicoService) {}

  @Get('negocio')
  negocio(): Promise<NegocioPublicoApi> {
    return this.publico.negocio();
  }

  @Get('pan')
  pan(): Promise<PanesPublicosApi> {
    return this.publico.pan();
  }
}

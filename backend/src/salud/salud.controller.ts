import { Controller, Get } from '@nestjs/common';
import type { SaludApi } from '@el-trigal/shared';
import { Publico } from '../auth/decoradores';
import { Reloj } from '../comun/reloj';

@Controller('salud')
export class SaludController {
  constructor(private readonly reloj: Reloj) {}

  /** SPEC-015 §6 y L3: la caja mide aquí si hay conexión y el desfase de su reloj con el del servidor. */
  @Publico()
  @Get()
  salud(): SaludApi {
    return { ok: true, horaServidor: this.reloj.ahora().toISOString() };
  }
}

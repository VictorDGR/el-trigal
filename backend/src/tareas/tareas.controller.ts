import { timingSafeEqual } from 'node:crypto';
import { Controller, Headers, HttpCode, Post, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { Publico } from '../auth/decoradores';
import { ReservasService } from '../reservas/reservas.service';
import { OutboxService } from '../outbox/outbox.service';
import { CierresService } from '../cierres/cierres.service';

/** Compara el encabezado con TAREAS_SECRET (tiempo constante). */
export function tareaAutorizada(encabezado: string | undefined): void {
  const secreto = process.env.TAREAS_SECRET?.trim();
  if (!secreto) throw new ServiceUnavailableException('Tareas no configuradas');
  const esperado = Buffer.from(`Bearer ${secreto}`);
  const recibido = Buffer.from(encabezado ?? '');
  if (recibido.length !== esperado.length || !timingSafeEqual(recibido, esperado)) throw new UnauthorizedException('Tarea no autorizada');
}

/**
 * Tareas programadas (E2.3): sin procesos permanentes; cada una es un POST protegido con TAREAS_SECRET.
 * En la nube las llama el cron del proveedor (SPEC-016); en local, TareasLocales.
 */
@Publico()
@Controller('tareas')
export class TareasController {
  constructor(
    private readonly reservas: ReservasService,
    private readonly outbox: OutboxService,
    private readonly cierres: CierresService,
  ) {}

  /** SPEC-013 §5 / SPEC-014 §3: cierra el día a la hora configurada (idempotente). */
  @Post('cierre-automatico')
  @HttpCode(200)
  cierreAutomatico(@Headers('authorization') autorizacion: string | undefined) {
    tareaAutorizada(autorizacion);
    return this.cierres.cierreAutomatico();
  }

  /** SPEC-013 §4: envía a Make los eventos pendientes, con reintentos. */
  @Post('outbox')
  @HttpCode(200)
  enviarOutbox(@Headers('authorization') autorizacion: string | undefined) {
    tareaAutorizada(autorizacion);
    return this.outbox.procesar();
  }

  @Post('vencer-reservas')
  @HttpCode(200)
  vencerReservas(@Headers('authorization') autorizacion: string | undefined): Promise<{ vencidas: number }> {
    tareaAutorizada(autorizacion);
    return this.reservas.vencer();
  }
}

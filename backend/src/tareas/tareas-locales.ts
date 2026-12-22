import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ReservasService } from '../reservas/reservas.service';
import { OutboxService } from '../outbox/outbox.service';
import { CierresService } from '../cierres/cierres.service';

const CADA_MS = 60_000;

/**
 * SOLO EN LOCAL (E2.3): con TAREAS_LOCALES=true corre las tareas cada minuto dentro del backend.
 * En la nube queda apagado y las llama el cron del proveedor.
 */
@Injectable()
export class TareasLocales implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Tareas');
  private intervalo?: NodeJS.Timeout;
  private arranque?: NodeJS.Timeout;

  constructor(
    private readonly reservas: ReservasService,
    private readonly outbox: OutboxService,
    private readonly cierres: CierresService,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.TAREAS_LOCALES !== 'true') return;
    this.logger.log('Tareas locales activas: vencer reservas, cierre automático y envíos a Make cada minuto');
    // Al arrancar se corre una vez: si la PC estuvo apagada a la hora de cierre, se cierra el día pendiente.
    this.arranque = setTimeout(() => void this.correr(), 5_000);
    this.arranque.unref();
    this.intervalo = setInterval(() => void this.correr(), CADA_MS);
    this.intervalo.unref();
  }

  onModuleDestroy(): void {
    if (this.intervalo) clearInterval(this.intervalo);
    if (this.arranque) clearTimeout(this.arranque); // si la app se cierra antes de los 5 s, no corre
  }

  private async correr(): Promise<void> {
    try {
      const { vencidas } = await this.reservas.vencer();
      if (vencidas > 0) this.logger.log(`Reservas vencidas: ${vencidas}`);
    } catch (e) {
      this.logger.error(`No se pudo vencer reservas: ${e instanceof Error ? e.message : String(e)}`);
    }
    try {
      const c = await this.cierres.cierreAutomatico();
      if (c.cerrados.length) this.logger.log(`Día cerrado automáticamente: ${c.cerrados.join(', ')}`);
    } catch (e) {
      this.logger.error(`No se pudo hacer el cierre automático: ${e instanceof Error ? e.message : String(e)}`);
    }
    try {
      const r = await this.outbox.procesar();
      if (r.enviados + r.fallidos + r.reintentar > 0) this.logger.log(`Make: ${r.enviados} enviados, ${r.reintentar} por reintentar, ${r.fallidos} fallidos`);
    } catch (e) {
      this.logger.error(`No se pudo enviar a Make: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

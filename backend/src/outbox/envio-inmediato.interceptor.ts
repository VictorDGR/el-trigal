import { Injectable, Logger, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { tap, type Observable } from 'rxjs';
import { OutboxService } from './outbox.service';

/**
 * SPEC-016 §3.4: en Vercel, después de responder un cambio (POST/PATCH/PUT/DELETE), intenta enviar a Make
 * lo que quedó en el outbox sin que la respuesta espere (`waitUntil`). cron-job.org queda como respaldo.
 * En local no hace nada (ahí lo hacen las tareas locales cada minuto).
 */
@Injectable()
export class EnvioInmediatoInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Outbox');
  constructor(private readonly outbox: OutboxService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<Request>();
    const aplica = !!process.env.VERCEL && req.method !== 'GET' && !req.path.includes('/tareas/');
    return next.handle().pipe(
      tap({
        complete: () => {
          if (!aplica) return;
          void import('@vercel/functions').then(({ waitUntil }) =>
            waitUntil(this.outbox.procesar().catch((e: unknown) => this.logger.warn(`Envío inmediato: ${e instanceof Error ? e.message : String(e)}`))),
          );
        },
      }),
    );
  }
}

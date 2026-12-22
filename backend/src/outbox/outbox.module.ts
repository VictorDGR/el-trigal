import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ClienteMake } from './cliente-make';
import { EnvioInmediatoInterceptor } from './envio-inmediato.interceptor';
import { OutboxController } from './outbox.controller';
import { OutboxService } from './outbox.service';

@Global()
@Module({
  controllers: [OutboxController],
  providers: [OutboxService, ClienteMake, { provide: APP_INTERCEPTOR, useClass: EnvioInmediatoInterceptor }],
  exports: [OutboxService],
})
export class OutboxModule {}

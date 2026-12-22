import { Module } from '@nestjs/common';
import { PublicoModule } from '../publico/publico.module';
import { NegocioController } from './negocio.controller';
import { NegocioService } from './negocio.service';

@Module({ imports: [PublicoModule], controllers: [NegocioController], providers: [NegocioService] })
export class NegocioModule {}

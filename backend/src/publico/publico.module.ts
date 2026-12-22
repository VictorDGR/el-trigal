import { Module } from '@nestjs/common';
import { CarrosModule } from '../carros/carros.module';
import { PublicoController } from './publico.controller';
import { PublicoService } from './publico.service';

@Module({ imports: [CarrosModule], controllers: [PublicoController], providers: [PublicoService], exports: [PublicoService] })
export class PublicoModule {}

import { Module } from '@nestjs/common';
import { AnulacionesController } from './anulaciones.controller';
import { AnulacionesService } from './anulaciones.service';

@Module({ controllers: [AnulacionesController], providers: [AnulacionesService] })
export class AnulacionesModule {}

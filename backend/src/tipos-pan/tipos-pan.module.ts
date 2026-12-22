import { Module } from '@nestjs/common';
import { TiposPanController } from './tipos-pan.controller';

@Module({ controllers: [TiposPanController] })
export class TiposPanModule {}

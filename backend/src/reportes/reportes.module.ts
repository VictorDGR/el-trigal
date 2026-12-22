import { Module } from '@nestjs/common';
import { VentasModule } from '../ventas/ventas.module';
import { ReportesController } from './reportes.controller';
import { ReportesService } from './reportes.service';

@Module({ imports: [VentasModule], controllers: [ReportesController], providers: [ReportesService] })
export class ReportesModule {}

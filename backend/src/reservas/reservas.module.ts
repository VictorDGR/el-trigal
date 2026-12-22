import { Module } from '@nestjs/common';
import { CarrosModule } from '../carros/carros.module';
import { CajaReservasController, PortalReservasController, ReservasAdminController } from './reservas.controller';
import { ReservasService } from './reservas.service';

@Module({ imports: [CarrosModule], controllers: [PortalReservasController, ReservasAdminController, CajaReservasController], providers: [ReservasService], exports: [ReservasService] })
export class ReservasModule {}

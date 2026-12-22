import { Module } from '@nestjs/common';
import { TurnosModule } from '../turnos/turnos.module';
import { CarrosModule } from '../carros/carros.module';
import { AdminSyncController, SyncController } from './sync.controller';
import { SyncService } from './sync.service';

@Module({ imports: [TurnosModule, CarrosModule], controllers: [SyncController, AdminSyncController], providers: [SyncService] })
export class SyncModule {}

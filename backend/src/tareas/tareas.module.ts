import { Module } from '@nestjs/common';
import { ReservasModule } from '../reservas/reservas.module';
import { CierresModule } from '../cierres/cierres.module';
import { TareasController } from './tareas.controller';
import { TareasLocales } from './tareas-locales';

@Module({ imports: [ReservasModule, CierresModule], controllers: [TareasController], providers: [TareasLocales] })
export class TareasModule {}

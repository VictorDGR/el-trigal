import { SyncModule } from './sync/sync.module';
import { Module } from '@nestjs/common';
import { ComunModule } from './comun/comun.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { TurnosModule } from './turnos/turnos.module';
import { TiposPanModule } from './tipos-pan/tipos-pan.module';
import { VentasModule } from './ventas/ventas.module';
import { CarrosModule } from './carros/carros.module';
import { ClientesModule } from './clientes/clientes.module';
import { AnulacionesModule } from './anulaciones/anulaciones.module';
import { ReportesModule } from './reportes/reportes.module';
import { SaludController } from './salud/salud.controller';
import { PortalModule } from './portal/portal.module';
import { VinculosModule } from './vinculos/vinculos.module';
import { PublicoModule } from './publico/publico.module';
import { NegocioModule } from './negocio/negocio.module';
import { ReservasModule } from './reservas/reservas.module';
import { TareasModule } from './tareas/tareas.module';
import { OutboxModule } from './outbox/outbox.module';
import { CierresModule } from './cierres/cierres.module';

@Module({
  imports: [ComunModule, PrismaModule, AuthModule, UsuariosModule, TurnosModule, TiposPanModule, VentasModule, CarrosModule, ClientesModule, AnulacionesModule, ReportesModule, PortalModule, VinculosModule, PublicoModule, NegocioModule, ReservasModule, TareasModule, OutboxModule, CierresModule, SyncModule],
  controllers: [SaludController],
})
export class AppModule {}

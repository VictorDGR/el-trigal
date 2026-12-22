import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as argon2 from 'argon2';
import { AppModule } from '../src/app.module';
import { configurarApp } from '../src/configurar-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { Reloj } from '../src/comun/reloj';
import { PrismaFalso, RelojFalso } from './prisma-falso';
import { ClienteGoogle } from '../src/auth/google/cliente-google';
import { ClienteMake } from '../src/outbox/cliente-make';

export const ADMIN_PASSWORD = 'clave-admin-1';
export const PIN_CAJERO = '4826';

export interface Contexto {
  app: NestExpressApplication;
  db: PrismaFalso;
  reloj: RelojFalso;
  adminId: number;
  cajeroId: number;
  normalId: number;
  hamburguesaId: number;
}

export async function crearAppDePrueba(opciones: { frontendDist?: string; clienteGoogle?: Partial<ClienteGoogle>; clienteMake?: Partial<ClienteMake> } = {}): Promise<Contexto> {
  const db = new PrismaFalso();
  const reloj = new RelojFalso();
  const admin = db.agregar({ nombre: 'Administrador', rol: 'ADMIN', usuario: 'admin', passwordHash: await argon2.hash(ADMIN_PASSWORD) });
  const cajero = db.agregar({ nombre: 'Cajero 1', rol: 'CAJERO', pinHash: await argon2.hash(PIN_CAJERO) });
  // Datos iniciales de la Constitución §4.2
  const normal = db.tipoPan.agregar({ nombre: 'Pan normal', precioCentavos: 80, vendajePorcentaje: 15, umbralVendajeCentavos: 1000, panesPorLata: 20 });
  const hamburguesa = db.tipoPan.agregar({ nombre: 'Pan hamburguesa', precioCentavos: 90, vendajePorcentaje: 0, umbralVendajeCentavos: 0, panesPorLata: 18 });
  // SPEC-015: la migración crea la fila inicial del historial de precios.
  for (const t of [normal, hamburguesa]) {
    db.historialPrecio.agregar({ tipoPanId: t.id, precioCentavos: t.precioCentavos as number, vendajePorcentaje: t.vendajePorcentaje as number, umbralVendajeCentavos: t.umbralVendajeCentavos as number, vigenteDesde: new Date('2000-01-01T00:00:00Z') });
  }

  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .overrideProvider(Reloj)
    .useValue(reloj)
    // Nunca se habla con Google de verdad en las pruebas (SPEC-009 §10).
    .overrideProvider(ClienteGoogle)
    .useValue(opciones.clienteGoogle ?? { intercambiarCodigo: () => Promise.reject(new Error('Google no disponible en pruebas')) })
    // Nunca se envía nada a Make de verdad en las pruebas (SPEC-013).
    .overrideProvider(ClienteMake)
    .useValue(opciones.clienteMake ?? { enviar: () => Promise.resolve({ ok: false, status: null, error: 'Make no disponible en pruebas' }) })
    .compile();
  const app = modulo.createNestApplication<NestExpressApplication>();
  configurarApp(app, { frontendDist: opciones.frontendDist });
  await app.init();
  return { app, db, reloj, adminId: admin.id, cajeroId: cajero.id, normalId: normal.id, hamburguesaId: hamburguesa.id };
}

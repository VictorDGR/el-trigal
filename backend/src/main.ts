import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configurarApp, FRONTEND_DIST_POR_DEFECTO } from './configurar-app';

// `node dist/main.js --produccion` fuerza producción en cualquier sistema (Windows incluido).
// Se fija antes de leer .env: loadEnvFile no reemplaza variables ya definidas.
if (process.argv.includes('--produccion')) process.env.NODE_ENV = 'production';

// Carga backend/.env si existe (función nativa de Node, sin dependencias)
const archivoEnv = join(__dirname, '..', '.env');
if (existsSync(archivoEnv)) process.loadEnvFile(archivoEnv);

async function iniciar(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const produccion = process.env.NODE_ENV === 'production';

  // SPEC-016: en Vercel el frontend lo sirve Vercel (proyecto aparte); el backend solo atiende /api.
  configurarApp(app, { frontendDist: produccion && !process.env.VERCEL ? FRONTEND_DIST_POR_DEFECTO : undefined });

  const puerto = Number(process.env.PORT ?? 3000);
  await app.listen(puerto, '0.0.0.0');
  console.log(`[El Trigal] Servidor en http://0.0.0.0:${puerto} (${produccion ? 'producción' : 'desarrollo'})`);
}

void iniciar();

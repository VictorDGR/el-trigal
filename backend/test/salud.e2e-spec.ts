import 'reflect-metadata';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { crearAppDePrueba } from './app-de-prueba';

async function crearApp(frontendDist?: string): Promise<NestExpressApplication> {
  return (await crearAppDePrueba({ frontendDist })).app;
}

describe('GET /api/salud', () => {
  let app: NestExpressApplication;
  beforeAll(async () => (app = await crearApp()));
  afterAll(async () => app.close());

  it('responde { ok: true } con la hora del servidor (SPEC-015 L3)', async () => {
    const r = await request(app.getHttpServer()).get('/api/salud').expect(200);
    expect(r.body.ok).toBe(true);
    expect(Number.isNaN(Date.parse(r.body.horaServidor))).toBe(false);
  });
});

describe('Producción: el backend sirve frontend/dist', () => {
  let app: NestExpressApplication;
  let dist: string;

  beforeAll(async () => {
    dist = mkdtempSync(join(tmpdir(), 'el-trigal-dist-'));
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>El Trigal</title>');
    writeFileSync(join(dist, 'manifest.webmanifest'), '{"name":"El Trigal"}');
    app = await crearApp(dist);
  });
  afterAll(async () => {
    await app.close();
    rmSync(dist, { recursive: true, force: true });
  });

  it('sirve index.html en la raíz', async () => {
    const r = await request(app.getHttpServer()).get('/').expect(200);
    expect(r.text).toContain('El Trigal');
  });

  it('sirve archivos estáticos', async () => {
    const r = await request(app.getHttpServer()).get('/manifest.webmanifest').expect(200);
    expect(r.text).toContain('El Trigal');
  });

  it('las rutas del frontend (SPA) devuelven index.html', async () => {
    const r = await request(app.getHttpServer()).get('/caja').expect(200);
    expect(r.text).toContain('<title>El Trigal</title>');
  });

  it('/api/salud sigue respondiendo', async () => {
    await request(app.getHttpServer()).get('/api/salud').expect(200).expect((r) => expect(r.body.ok).toBe(true));
  });

  it('una ruta /api inexistente da 404, no index.html', async () => {
    const r = await request(app.getHttpServer()).get('/api/no-existe').expect(404);
    expect(r.body).toEqual({ statusCode: 404, message: 'Ruta no encontrada' });
  });
});

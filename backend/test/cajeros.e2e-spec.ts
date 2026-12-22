import request from 'supertest';
import type { App } from 'supertest/types';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';

let ctx: Contexto;
let http: App;
let tokenAdmin: string;

beforeEach(async () => {
  ctx = await crearAppDePrueba();
  http = ctx.app.getHttpServer() as App;
  tokenAdmin = (await request(http).post('/api/auth/admin').send({ usuario: 'admin', password: ADMIN_PASSWORD })).body.token;
});
afterEach(async () => ctx.app.close());

const comoAdmin = {
  get: (ruta: string) => request(http).get(ruta).set('Authorization', `Bearer ${tokenAdmin}`),
  post: (ruta: string, cuerpo: object) => request(http).post(ruta).set('Authorization', `Bearer ${tokenAdmin}`).send(cuerpo),
  patch: (ruta: string, cuerpo: object) => request(http).patch(ruta).set('Authorization', `Bearer ${tokenAdmin}`).send(cuerpo),
};

describe('Gestión de cajeros (admin)', () => {
  it('lista cajeros sin PIN ni hash', async () => {
    const r = await comoAdmin.get('/api/usuarios/cajeros').expect(200);
    expect(r.body).toEqual([{ id: ctx.cajeroId, nombre: 'Cajero 1', activo: true }]);
  });

  it('crea un cajero que puede entrar con su PIN', async () => {
    const r = await comoAdmin.post('/api/usuarios/cajeros', { nombre: '  Ana  ', pin: '0042' }).expect(201);
    expect(r.body).toEqual({ id: expect.any(Number), nombre: 'Ana', activo: true });
    await request(http).post('/api/auth/pin').send({ cajeroId: r.body.id, pin: '0042' }).expect(200);
  });

  it('rechaza crear con PIN inválido (400)', async () => {
    const r = await comoAdmin.post('/api/usuarios/cajeros', { nombre: 'Ana', pin: '12' }).expect(400);
    expect(r.body.message).toBe('El PIN debe tener de 4 a 6 dígitos');
  });

  it('edita nombre y PIN', async () => {
    await comoAdmin.patch(`/api/usuarios/cajeros/${ctx.cajeroId}`, { nombre: 'María', pin: '9999' }).expect(200);
    await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO }).expect(401);
    const r = await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: '9999' }).expect(200);
    expect(r.body.usuario.nombre).toBe('María');
  });

  it('desactivar: no puede entrar y desaparece de la lista del login', async () => {
    await comoAdmin.patch(`/api/usuarios/cajeros/${ctx.cajeroId}`, { activo: false }).expect(200);
    const r = await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO }).expect(401);
    expect(r.body.message).toBe('Tu usuario fue desactivado');
    expect((await request(http).get('/api/auth/cajeros')).body).toEqual([]);
    // No se borra: sigue en la lista del admin
    expect((await comoAdmin.get('/api/usuarios/cajeros')).body).toEqual([{ id: ctx.cajeroId, nombre: 'Cajero 1', activo: false }]);
  });

  it('un cajero desactivado pierde acceso inmediatamente, aunque tenga sesión abierta', async () => {
    const tokenCajero = (await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO })).body.token;
    await request(http).get('/api/auth/yo').set('Authorization', `Bearer ${tokenCajero}`).expect(200);

    await comoAdmin.patch(`/api/usuarios/cajeros/${ctx.cajeroId}`, { activo: false }).expect(200);

    const r = await request(http).get('/api/auth/yo').set('Authorization', `Bearer ${tokenCajero}`).expect(401);
    expect(r.body).toEqual({ statusCode: 401, message: 'Tu usuario fue desactivado' });
  });

  it('reactivar permite volver a entrar', async () => {
    await comoAdmin.patch(`/api/usuarios/cajeros/${ctx.cajeroId}`, { activo: false }).expect(200);
    await comoAdmin.patch(`/api/usuarios/cajeros/${ctx.cajeroId}`, { activo: true }).expect(200);
    await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO }).expect(200);
  });

  it('no permite editar al admin por esta ruta (404)', async () => {
    const r = await comoAdmin.patch(`/api/usuarios/cajeros/${ctx.adminId}`, { activo: false }).expect(404);
    expect(r.body.message).toBe('Cajero no encontrado');
  });

  it('id inválido o inexistente → 404', async () => {
    await comoAdmin.patch('/api/usuarios/cajeros/abc', { activo: false }).expect(404);
    await comoAdmin.patch('/api/usuarios/cajeros/999', { activo: false }).expect(404);
  });

  it('PATCH sin cambios → 400', async () => {
    const r = await comoAdmin.patch(`/api/usuarios/cajeros/${ctx.cajeroId}`, {}).expect(400);
    expect(r.body.message).toBe('No hay cambios para guardar');
  });
});

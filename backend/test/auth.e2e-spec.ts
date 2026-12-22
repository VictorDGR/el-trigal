import request from 'supertest';
import type { App } from 'supertest/types';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';

const BLOQUEADO = { statusCode: 423, message: 'Demasiados intentos. Espera 5 minutos.' };

let ctx: Contexto;
let http: App;

beforeEach(async () => {
  ctx = await crearAppDePrueba();
  http = ctx.app.getHttpServer() as App;
});
afterEach(async () => ctx.app.close());

const loginAdmin = (password: string, usuario = 'admin') =>
  request(http).post('/api/auth/admin').send({ usuario, password });
const loginPin = (pin: string, cajeroId = ctx.cajeroId) => request(http).post('/api/auth/pin').send({ cajeroId, pin });
const tokenAdmin = async () => (await loginAdmin(ADMIN_PASSWORD).expect(200)).body.token as string;
const tokenCajero = async () => (await loginPin(PIN_CAJERO).expect(200)).body.token as string;

/** Decodifica la parte de datos del JWT (solo para revisar la expiración en las pruebas). */
const contenidoToken = (token: string) =>
  JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as { iat: number; exp: number };

describe('Login', () => {
  it('admin entra con usuario y contraseña (token de 8 h)', async () => {
    const r = await loginAdmin(ADMIN_PASSWORD).expect(200);
    expect(r.body.usuario).toEqual({ id: ctx.adminId, nombre: 'Administrador', rol: 'ADMIN' });
    const { iat, exp } = contenidoToken(r.body.token);
    expect(exp - iat).toBe(8 * 3600);
  });

  it('cajero entra con PIN (token de 12 h)', async () => {
    const r = await loginPin(PIN_CAJERO).expect(200);
    expect(r.body.usuario).toEqual({ id: ctx.cajeroId, nombre: 'Cajero 1', rol: 'CAJERO' });
    const { iat, exp } = contenidoToken(r.body.token);
    expect(exp - iat).toBe(12 * 3600);
  });

  it('contraseña incorrecta → 401 en español', async () => {
    const r = await loginAdmin('otra-clave').expect(401);
    expect(r.body).toEqual({ statusCode: 401, message: 'Usuario o contraseña incorrectos' });
  });

  it('usuario admin inexistente → el mismo 401 (no revela si existe)', async () => {
    const r = await loginAdmin(ADMIN_PASSWORD, 'nadie').expect(401);
    expect(r.body.message).toBe('Usuario o contraseña incorrectos');
  });

  it('PIN incorrecto → 401 "PIN incorrecto"', async () => {
    const r = await loginPin('0000').expect(401);
    expect(r.body.message).toBe('PIN incorrecto');
  });

  it('el PIN no sirve para entrar con el id del admin', async () => {
    await loginPin('1234', ctx.adminId).expect(401);
  });

  it('datos inválidos → 400 con mensaje en español', async () => {
    const r = await loginPin('12').expect(400);
    expect(r.body.message).toBe('El PIN debe tener de 4 a 6 dígitos');
  });

  it('JSON mal formado → 400 "Datos inválidos" (sin detalles internos)', async () => {
    const r = await request(http)
      .post('/api/auth/pin')
      .set('Content-Type', 'application/json')
      .send('{"cajeroId": 1, "pin": ')
      .expect(400);
    expect(r.body).toEqual({ statusCode: 400, message: 'Datos inválidos' });
  });

  it('GET /api/auth/cajeros lista solo cajeros activos, sin hashes', async () => {
    ctx.db.agregar({ nombre: 'Inactivo', rol: 'CAJERO', activo: false, pinHash: 'x' });
    const r = await request(http).get('/api/auth/cajeros').expect(200);
    expect(r.body).toEqual([{ id: ctx.cajeroId, nombre: 'Cajero 1' }]);
  });

  it('GET /api/auth/yo devuelve el usuario de la sesión', async () => {
    const token = await tokenCajero();
    const r = await request(http).get('/api/auth/yo').set('Authorization', `Bearer ${token}`).expect(200);
    expect(r.body).toEqual({ id: ctx.cajeroId, nombre: 'Cajero 1', rol: 'CAJERO' });
  });

  it('sin token → 401 "Inicia sesión para continuar"', async () => {
    const r = await request(http).get('/api/auth/yo').expect(401);
    expect(r.body.message).toBe('Inicia sesión para continuar');
  });

  it('token falso o vencido → 401 "Tu sesión expiró. Vuelve a entrar."', async () => {
    const r = await request(http).get('/api/auth/yo').set('Authorization', 'Bearer abc.def.ghi').expect(401);
    expect(r.body.message).toBe('Tu sesión expiró. Vuelve a entrar.');
  });
});

describe('Roles', () => {
  it('un cajero no puede llamar rutas de admin (403)', async () => {
    const token = await tokenCajero();
    const r = await request(http).get('/api/usuarios/cajeros').set('Authorization', `Bearer ${token}`).expect(403);
    expect(r.body.message).toBe('No tienes permiso para esta acción');
  });

  it('un cajero no puede usar PATCH /api/auth/admin/password (403)', async () => {
    const token = await tokenCajero();
    await request(http)
      .patch('/api/auth/admin/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ passwordActual: PIN_CAJERO, passwordNueva: 'nueva-clave-99' })
      .expect(403);
  });
});

describe('Bloqueo por intentos fallidos', () => {
  it('5 PIN incorrectos bloquean 5 minutos; el 5.º ya responde 423', async () => {
    for (let i = 0; i < 4; i++) await loginPin('0000').expect(401);
    expect((await loginPin('0000').expect(423)).body).toEqual(BLOQUEADO);
    // Bloqueado aunque el PIN sea correcto
    expect((await loginPin(PIN_CAJERO).expect(423)).body).toEqual(BLOQUEADO);
    ctx.reloj.avanzarMinutos(4.9);
    await loginPin(PIN_CAJERO).expect(423);
    ctx.reloj.avanzarMinutos(0.2);
    await loginPin(PIN_CAJERO).expect(200);
  });

  it('5 contraseñas de admin incorrectas bloquean 5 minutos (423 aunque la contraseña sea correcta)', async () => {
    for (let i = 0; i < 4; i++) await loginAdmin('mala').expect(401);
    await loginAdmin('mala').expect(423);
    expect((await loginAdmin(ADMIN_PASSWORD).expect(423)).body).toEqual(BLOQUEADO);
    ctx.reloj.avanzarMinutos(5.1);
    await loginAdmin(ADMIN_PASSWORD).expect(200);
  });

  it('el bloqueo es por usuario: bloquear al cajero no afecta al admin', async () => {
    for (let i = 0; i < 5; i++) await loginPin('0000');
    await loginAdmin(ADMIN_PASSWORD).expect(200);
  });

  it('un login correcto reinicia el contador (cajero)', async () => {
    for (let i = 0; i < 4; i++) await loginPin('0000').expect(401);
    await loginPin(PIN_CAJERO).expect(200);
    expect(ctx.db.buscar(ctx.cajeroId).intentosFallidos).toBe(0);
    for (let i = 0; i < 4; i++) await loginPin('0000').expect(401); // vuelve a contar desde 0
    await loginPin(PIN_CAJERO).expect(200);
  });

  it('un login correcto reinicia el contador (admin)', async () => {
    for (let i = 0; i < 4; i++) await loginAdmin('mala').expect(401);
    await loginAdmin(ADMIN_PASSWORD).expect(200);
    expect(ctx.db.buscar(ctx.adminId).intentosFallidos).toBe(0);
    await loginAdmin('mala').expect(401);
  });
});

describe('Cambio de contraseña del admin', () => {
  const cambiar = (token: string, cuerpo: object) =>
    request(http).patch('/api/auth/admin/password').set('Authorization', `Bearer ${token}`).send(cuerpo);

  it('cambia la contraseña: entra con la nueva y no con la anterior', async () => {
    const token = await tokenAdmin();
    expect((await cambiar(token, { passwordActual: ADMIN_PASSWORD, passwordNueva: 'nueva-clave-99' }).expect(200)).body).toEqual({ ok: true });
    await loginAdmin(ADMIN_PASSWORD).expect(401);
    await loginAdmin('nueva-clave-99').expect(200);
  });

  it('actual incorrecta → 401 "La contraseña actual no es correcta"', async () => {
    const token = await tokenAdmin();
    const r = await cambiar(token, { passwordActual: 'equivocada', passwordNueva: 'nueva-clave-99' }).expect(401);
    expect(r.body.message).toBe('La contraseña actual no es correcta');
  });

  it('nueva con menos de 8 caracteres → 400', async () => {
    const token = await tokenAdmin();
    const r = await cambiar(token, { passwordActual: ADMIN_PASSWORD, passwordNueva: 'corta' }).expect(400);
    expect(r.body.message).toBe('La contraseña nueva debe tener al menos 8 caracteres');
  });

  it('nueva igual a la actual → 400', async () => {
    const token = await tokenAdmin();
    const r = await cambiar(token, { passwordActual: ADMIN_PASSWORD, passwordNueva: ADMIN_PASSWORD }).expect(400);
    expect(r.body.message).toBe('La contraseña nueva debe ser distinta de la actual');
  });

  it('5 contraseñas actuales incorrectas bloquean al admin 5 minutos (también el login responde 423)', async () => {
    const token = await tokenAdmin();
    for (let i = 0; i < 4; i++) await cambiar(token, { passwordActual: 'mala', passwordNueva: 'nueva-clave-99' }).expect(401);
    await cambiar(token, { passwordActual: 'mala', passwordNueva: 'nueva-clave-99' }).expect(423);
    await cambiar(token, { passwordActual: ADMIN_PASSWORD, passwordNueva: 'nueva-clave-99' }).expect(423);
    await loginAdmin(ADMIN_PASSWORD).expect(423);
    ctx.reloj.avanzarMinutos(5.1);
    await loginAdmin(ADMIN_PASSWORD).expect(200);
  });

  it('la contraseña nunca se devuelve ni se guarda en texto plano', async () => {
    const token = await tokenAdmin();
    await cambiar(token, { passwordActual: ADMIN_PASSWORD, passwordNueva: 'nueva-clave-99' }).expect(200);
    const hash = ctx.db.buscar(ctx.adminId).passwordHash ?? '';
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).not.toContain('nueva-clave-99');
  });
});

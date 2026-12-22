import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import request from 'supertest';
import type { App } from 'supertest/types';
import { CLAVE_PUBLICO, CLAVE_ROLES } from '../src/auth/decoradores';
import { DatosIdToken, ErrorGoogle } from '../src/auth/google/cliente-google';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';

/** Pruebas de SPEC-009: Google Auth, perfil del cliente, vínculos y permisos. */

const ENTORNO = {
  GOOGLE_CLIENT_ID: 'cliente-prueba.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'secreto-google-prueba',
  GOOGLE_REDIRECT_URI: 'http://localhost:5173/api/auth/google/callback',
  URL_FRONTEND: 'http://localhost:5173',
  ADMIN_EMAILS: ' Dueno@Gmail.com , otro@gmail.com',
};

/** Falso de Google: devuelve las afirmaciones que fije la prueba (o falla). */
const google = {
  datos: {} as DatosIdToken,
  fallar: false,
  intercambiarCodigo: async (): Promise<DatosIdToken> => {
    if (google.fallar) throw new ErrorGoogle('sin red');
    return google.datos;
  },
};

let ctx: Contexto;
let http: App;

beforeEach(async () => {
  Object.assign(process.env, ENTORNO);
  google.fallar = false;
  ctx = await crearAppDePrueba({ clienteGoogle: google });
  http = ctx.app.getHttpServer() as App;
});
afterEach(async () => {
  await ctx.app.close();
  for (const clave of Object.keys(ENTORNO)) delete process.env[clave];
});

const tokenAdmin = async () => (await request(http).post('/api/auth/admin').send({ usuario: 'admin', password: ADMIN_PASSWORD }).expect(200)).body.token as string;
const tokenCajero = async () => (await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO }).expect(200)).body.token as string;
const contenido = (token: string) => JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as Record<string, unknown>;

interface Inicio {
  state: string;
  nonce: string;
  cookie: string;
}

async function iniciar(volver = 'portal'): Promise<Inicio> {
  const r = await request(http).get(`/api/auth/google?volver=${volver}`).expect(302);
  const url = new URL(r.headers.location as string);
  const cookie = ([] as string[]).concat(r.headers['set-cookie'] ?? [])[0]!.split(';')[0]!;
  return { state: url.searchParams.get('state')!, nonce: url.searchParams.get('nonce')!, cookie };
}

function afirmaciones(nonce: string, cambios: Partial<DatosIdToken> = {}): DatosIdToken {
  return {
    iss: 'https://accounts.google.com',
    aud: ENTORNO.GOOGLE_CLIENT_ID,
    exp: Math.floor(ctx.reloj.ahora().getTime() / 1000) + 3600,
    sub: 'sub-rosa',
    email: 'rosa@gmail.com',
    email_verified: true,
    name: 'Rosa Mamani',
    nonce,
    ...cambios,
  };
}

/** Termina el ingreso y devuelve la URL de destino y los datos del fragmento. */
async function callback(inicio: Inicio, cambios: Partial<DatosIdToken> = {}, consulta = 'code=abc') {
  google.datos = afirmaciones(inicio.nonce, cambios);
  const r = await request(http)
    .get(`/api/auth/google/callback?${consulta}&state=${encodeURIComponent(inicio.state)}`)
    .set('Cookie', inicio.cookie)
    .expect(302);
  const destino = r.headers.location as string;
  const [base, fragmento = ''] = destino.split('#');
  return { base, fragmento: new URLSearchParams(fragmento), setCookie: ([] as string[]).concat(r.headers['set-cookie'] ?? [])[0] ?? '' };
}

async function entrarComoCliente(cambios: Partial<DatosIdToken> = {}): Promise<string> {
  const r = await callback(await iniciar(), cambios);
  const token = r.fragmento.get('token');
  if (!token) throw new Error(`Sin token: ${r.fragmento.toString()}`);
  return token;
}

async function vincularGoogleAdmin(token: string, cambios: Partial<DatosIdToken> = {}) {
  const r = await request(http).post('/api/auth/google/vincular').set('Authorization', `Bearer ${token}`).expect(200);
  const url = new URL(r.body.url as string);
  const cookie = ([] as string[]).concat(r.headers['set-cookie'] ?? [])[0]!.split(';')[0]!;
  return callback({ state: url.searchParams.get('state')!, nonce: url.searchParams.get('nonce')!, cookie }, { sub: 'sub-dueno', email: 'dueno@gmail.com', ...cambios });
}

const conToken = (token: string) => ({ Authorization: `Bearer ${token}` });
const perfilValido = { nombre: 'Rosa Mamani', celular: '+591 7123 4567', nombreTienda: 'Tienda Rosita' };

describe('Ingreso con Google: configuración', () => {
  it('estado disponible con las 4 variables; sin ellas, apagado y 503', async () => {
    expect((await request(http).get('/api/auth/google/estado').expect(200)).body).toEqual({ disponible: true });
    delete process.env.GOOGLE_CLIENT_ID;
    expect((await request(http).get('/api/auth/google/estado').expect(200)).body).toEqual({ disponible: false });
    const r = await request(http).get('/api/auth/google').expect(503);
    expect(r.body.message).toBe('El ingreso con Google no está configurado');
  });

  it('destino de retorno inválido → 400', async () => {
    const r = await request(http).get('/api/auth/google?volver=caja').expect(400);
    expect(r.body.message).toBe('Destino de retorno no válido');
  });

  it('redirige a Google con los parámetros y deja la cookie HttpOnly del nonce', async () => {
    const r = await request(http).get('/api/auth/google?volver=admin').expect(302);
    const url = new URL(r.headers.location as string);
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('client_id')).toBe(ENTORNO.GOOGLE_CLIENT_ID);
    expect(url.searchParams.get('redirect_uri')).toBe(ENTORNO.GOOGLE_REDIRECT_URI);
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('response_type')).toBe('code');
    const cookie = ([] as string[]).concat(r.headers['set-cookie'] ?? [])[0]!;
    expect(cookie).toContain(`trigal_oauth=${url.searchParams.get('nonce')}`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/auth/google');
    expect(cookie).not.toContain('Secure');
  });
});

describe('Ingreso con Google: clientes', () => {
  it('cliente nuevo: crea el usuario CLIENTE y entrega un token de 30 días; al volver es el mismo usuario', async () => {
    const r = await callback(await iniciar());
    expect(r.base).toBe('http://localhost:5173/auth/google');
    expect(r.setCookie).toContain('Max-Age=0');
    const token = r.fragmento.get('token')!;
    const datos = contenido(token);
    expect(datos.rol).toBe('CLIENTE');
    expect(datos.via).toBe('google');
    expect((datos.exp as number) - (datos.iat as number)).toBe(30 * 24 * 3600);

    const usuarios = ctx.db.usuario.filas.filter((u) => u.rol === 'CLIENTE');
    expect(usuarios).toHaveLength(1);
    expect(usuarios[0]).toMatchObject({ nombre: 'Rosa Mamani', correo: 'rosa@gmail.com', googleSub: 'sub-rosa', usuario: null, pinHash: null });

    await entrarComoCliente({ email: 'ROSA@gmail.com' });
    expect(ctx.db.usuario.filas.filter((u) => u.rol === 'CLIENTE')).toHaveLength(1);

    const yo = await request(http).get('/api/auth/yo').set(conToken(token)).expect(200);
    expect(yo.body).toEqual({ id: usuarios[0]!.id, nombre: 'Rosa Mamani', rol: 'CLIENTE', perfilCompleto: false });
  });

  it('estado alterado, cookie distinta o sin cookie → estado_invalido', async () => {
    const inicio = await iniciar();
    const alterado = await callback({ ...inicio, state: inicio.state.slice(0, -2) + 'xx' });
    expect(alterado.fragmento.get('error')).toBe('estado_invalido');
    const otraCookie = await callback({ ...inicio, cookie: 'trigal_oauth=otro' });
    expect(otraCookie.fragmento.get('error')).toBe('estado_invalido');
    const sinCookie = await callback({ ...inicio, cookie: 'otra=1' });
    expect(sinCookie.fragmento.get('error')).toBe('estado_invalido');
    expect(ctx.db.usuario.filas.filter((u) => u.rol === 'CLIENTE')).toHaveLength(0);
  });

  it('el usuario cancela en Google → cancelado (con el destino de retorno)', async () => {
    const r = await callback(await iniciar('admin'), {}, 'error=access_denied');
    expect(r.fragmento.get('error')).toBe('cancelado');
    expect(r.fragmento.get('volver')).toBe('admin');
  });

  it.each([
    ['aud de otra app', { aud: 'otra-app' }],
    ['emisor falso', { iss: 'https://evil.example.com' }],
    ['nonce distinto', { nonce: 'otro' }],
    ['token vencido', { exp: 1 }],
  ])('%s → google_fallo', async (_caso, cambios) => {
    const r = await callback(await iniciar(), cambios as Partial<DatosIdToken>);
    expect(r.fragmento.get('error')).toBe('google_fallo');
  });

  it('correo no verificado → correo_no_verificado; Google sin respuesta → google_fallo', async () => {
    expect((await callback(await iniciar(), { email_verified: false })).fragmento.get('error')).toBe('correo_no_verificado');
    google.fallar = true;
    expect((await callback(await iniciar())).fragmento.get('error')).toBe('google_fallo');
  });

  it('el estado de OAuth no sirve como token de sesión', async () => {
    const inicio = await iniciar();
    await request(http).get('/api/auth/yo').set(conToken(inicio.state)).expect(401);
  });
});

describe('Ingreso con Google: admin', () => {
  it('un correo de ADMIN_EMAILS sin vincular no entra como admin', async () => {
    const r = await callback(await iniciar('admin'), { sub: 'sub-dueno', email: 'dueno@gmail.com' });
    expect(r.fragmento.get('error')).toBe('admin_sin_vincular');
    expect(ctx.db.usuario.filas.filter((u) => u.rol === 'CLIENTE')).toHaveLength(0);
  });

  it('vincula Google desde Mi cuenta y después entra con Google (8 h); la contraseña sigue funcionando', async () => {
    const admin = await tokenAdmin();
    const v = await vincularGoogleAdmin(admin);
    expect(v.base).toBe('http://localhost:5173/admin/cuenta');
    expect(v.fragmento.get('vinculado')).toBe('1');
    expect(ctx.db.buscar(ctx.adminId)).toMatchObject({ googleSub: 'sub-dueno', correo: 'dueno@gmail.com' });

    const yo = await request(http).get('/api/auth/yo').set(conToken(admin)).expect(200);
    expect(yo.body.googleVinculado).toBe('dueno@gmail.com');

    const r = await callback(await iniciar('admin'), { sub: 'sub-dueno', email: 'dueno@gmail.com' });
    const datos = contenido(r.fragmento.get('token')!);
    expect(datos).toMatchObject({ sub: ctx.adminId, rol: 'ADMIN', via: 'google' });
    expect((datos.exp as number) - (datos.iat as number)).toBe(8 * 3600);
    await tokenAdmin();
  });

  it('vincular: correo fuera de ADMIN_EMAILS o cuenta ya usada → error y no cambia nada', async () => {
    const admin = await tokenAdmin();
    const fuera = await vincularGoogleAdmin(admin, { email: 'intruso@gmail.com' });
    expect(fuera.base).toBe('http://localhost:5173/admin/cuenta');
    expect(fuera.fragmento.get('error')).toBe('vincular_no_permitido');

    await entrarComoCliente({ sub: 'sub-compartido', email: 'cliente@gmail.com' });
    const ocupado = await vincularGoogleAdmin(admin, { sub: 'sub-compartido' });
    expect(ocupado.fragmento.get('error')).toBe('vincular_ocupado');
    expect(ctx.db.buscar(ctx.adminId).googleSub).toBeNull();
  });

  it('si se saca el correo de ADMIN_EMAILS, la sesión de Google deja de servir al instante', async () => {
    await vincularGoogleAdmin(await tokenAdmin());
    const r = await callback(await iniciar('admin'), { sub: 'sub-dueno', email: 'dueno@gmail.com' });
    const tokenGoogle = r.fragmento.get('token')!;
    await request(http).get('/api/turnos').set(conToken(tokenGoogle)).expect(200);

    process.env.ADMIN_EMAILS = 'otro@gmail.com';
    const sinPermiso = await request(http).get('/api/turnos').set(conToken(tokenGoogle)).expect(401);
    expect(sinPermiso.body.message).toBe('Este correo ya no tiene acceso de administrador');
    // Con contraseña sigue entrando.
    await request(http).get('/api/turnos').set(conToken(await tokenAdmin())).expect(200);
    // Y por Google ya no.
    const otra = await callback(await iniciar('admin'), { sub: 'sub-dueno', email: 'dueno@gmail.com' });
    expect(otra.fragmento.get('error')).toBe('admin_sin_permiso');
  });

  it('desvincular Google; sin Google vinculado → 409', async () => {
    const admin = await tokenAdmin();
    await vincularGoogleAdmin(admin);
    await request(http).delete('/api/auth/google/vincular').set(conToken(admin)).expect(200);
    expect(ctx.db.buscar(ctx.adminId)).toMatchObject({ googleSub: null, correo: null });
    const r = await request(http).delete('/api/auth/google/vincular').set(conToken(admin)).expect(409);
    expect(r.body.message).toBe('Tu cuenta no tiene Google vinculado');
  });
});

describe('Portal: perfil y vínculo', () => {
  it('perfil inicial vacío, con el nombre de Google para prellenar', async () => {
    const token = await entrarComoCliente();
    const r = await request(http).get('/api/portal/perfil').set(conToken(token)).expect(200);
    expect(r.body).toEqual({ correo: 'rosa@gmail.com', nombreGoogle: 'Rosa Mamani', perfil: null, vinculo: { estado: 'SIN_CLIENTE' } });
  });

  it('guarda el perfil con el celular normalizado; celular inválido → 400', async () => {
    const token = await entrarComoCliente();
    const r = await request(http).put('/api/portal/perfil').set(conToken(token)).send(perfilValido).expect(200);
    expect(r.body).toEqual({ nombre: 'Rosa Mamani', celular: '71234567', nombreTienda: 'Tienda Rosita' });
    const malo = await request(http).put('/api/portal/perfil').set(conToken(token)).send({ ...perfilValido, celular: '2123 4567' }).expect(400);
    expect(malo.body.message).toBe('El celular debe tener 8 dígitos y empezar con 6 o 7 (puedes escribir +591 adelante)');
    await request(http).put('/api/portal/perfil').set(conToken(token)).send({ ...perfilValido, nombre: 'Rosa M.' }).expect(200);
    expect(ctx.db.perfilCliente.filas).toHaveLength(1);
    const yo = await request(http).get('/api/auth/yo').set(conToken(token)).expect(200);
    expect(yo.body).toMatchObject({ nombre: 'Rosa M.', perfilCompleto: true });
  });

  it('pedir vínculo sin perfil → 409', async () => {
    const token = await entrarComoCliente();
    const r = await request(http).post('/api/portal/vinculo').set(conToken(token)).send({ yaCompro: false }).expect(409);
    expect(r.body.message).toBe('Primero completa tu perfil');
  });

  it('"Soy nuevo": crea su Cliente sin aprobación y lo ve la caja', async () => {
    const token = await entrarComoCliente();
    await request(http).put('/api/portal/perfil').set(conToken(token)).send(perfilValido).expect(200);
    const r = await request(http).post('/api/portal/vinculo').set(conToken(token)).send({ yaCompro: false }).expect(200);
    expect(r.body).toEqual({ estado: 'VINCULADO' });
    const cliente = ctx.db.cliente.filas.at(-1)!;
    expect(cliente).toMatchObject({ nombre: 'Rosa Mamani', celular: '71234567' });
    expect(ctx.db.perfilCliente.filas[0]!.clienteId).toBe(cliente.id);

    const enCaja = await request(http).get('/api/clientes?q=Rosa').set(conToken(await tokenCajero())).expect(200);
    expect(enCaja.body.map((c: { id: number }) => c.id)).toContain(cliente.id);

    const otra = await request(http).post('/api/portal/vinculo').set(conToken(token)).send({ yaCompro: true }).expect(409);
    expect(otra.body.message).toBe('Tu cuenta ya está vinculada');
  });

  it('"Ya compro": solicitud con coincidencias; el admin aprueba y el portal muestra Vinculado', async () => {
    const existente = ctx.db.cliente.agregar({ nombre: 'Doña Rosa Mamani', celular: '7123-4567', creadoPorId: ctx.adminId });
    ctx.db.cliente.agregar({ nombre: 'Pedro Quispe', celular: '60000000', creadoPorId: ctx.adminId });
    const token = await entrarComoCliente();
    await request(http).put('/api/portal/perfil').set(conToken(token)).send(perfilValido).expect(200);
    const r = await request(http).post('/api/portal/vinculo').set(conToken(token)).send({ yaCompro: true, nota: 'Tienda en la calle Bolívar' }).expect(200);
    expect(r.body).toEqual({ estado: 'PENDIENTE' });
    const doble = await request(http).post('/api/portal/vinculo').set(conToken(token)).send({ yaCompro: false }).expect(409);
    expect(doble.body.message).toBe('Ya tienes una solicitud pendiente');

    const admin = await tokenAdmin();
    const lista = await request(http).get('/api/vinculos').set(conToken(admin)).expect(200);
    expect(lista.body).toHaveLength(1);
    expect(lista.body[0]).toMatchObject({
      nota: 'Tienda en la calle Bolívar',
      perfil: { nombre: 'Rosa Mamani', celular: '71234567', nombreTienda: 'Tienda Rosita', correo: 'rosa@gmail.com' },
    });
    expect(lista.body[0].coincidencias[0]).toEqual({ id: existente.id, nombre: 'Doña Rosa Mamani', celular: '7123-4567' });
    expect(lista.body[0].coincidencias.map((c: { nombre: string }) => c.nombre)).not.toContain('Pedro Quispe');

    const id = lista.body[0].id as number;
    await request(http).post(`/api/vinculos/${id}/aprobar`).set(conToken(admin)).send({ clienteId: existente.id }).expect(200);
    const perfil = await request(http).get('/api/portal/perfil').set(conToken(token)).expect(200);
    expect(perfil.body.vinculo).toEqual({ estado: 'VINCULADO' });
    expect(ctx.db.perfilCliente.filas[0]!.clienteId).toBe(existente.id);

    const otraVez = await request(http).post(`/api/vinculos/${id}/aprobar`).set(conToken(admin)).send({ clienteId: existente.id }).expect(409);
    expect(otraVez.body.message).toBe('La solicitud ya fue resuelta');
  });

  it('aprobar: cliente ocupado → 409; cliente o solicitud inexistente → 404', async () => {
    const admin = await tokenAdmin();
    const rosa = await entrarComoCliente();
    await request(http).put('/api/portal/perfil').set(conToken(rosa)).send(perfilValido).expect(200);
    await request(http).post('/api/portal/vinculo').set(conToken(rosa)).send({ yaCompro: false }).expect(200);
    const ocupado = ctx.db.perfilCliente.filas[0]!.clienteId as number;

    const ana = await entrarComoCliente({ sub: 'sub-ana', email: 'ana@gmail.com', name: 'Ana' });
    await request(http).put('/api/portal/perfil').set(conToken(ana)).send({ ...perfilValido, nombre: 'Ana Choque', celular: '61234567' }).expect(200);
    await request(http).post('/api/portal/vinculo').set(conToken(ana)).send({ yaCompro: true }).expect(200);
    const id = ctx.db.solicitudVinculo.filas[0]!.id;

    const r = await request(http).post(`/api/vinculos/${id}/aprobar`).set(conToken(admin)).send({ clienteId: ocupado }).expect(409);
    expect(r.body.message).toBe('Ese cliente ya está vinculado a otra cuenta');
    expect((await request(http).post(`/api/vinculos/${id}/aprobar`).set(conToken(admin)).send({ clienteId: 999 }).expect(404)).body.message).toBe('Cliente no encontrado');
    expect((await request(http).post('/api/vinculos/999/aprobar').set(conToken(admin)).send({ clienteId: ocupado }).expect(404)).body.message).toBe('Solicitud no encontrada');
    expect((await request(http).post('/api/vinculos/abc/rechazar').set(conToken(admin)).send({ comentario: 'No la conocemos' }).expect(404)).body.message).toBe('Solicitud no encontrada');
  });

  it('rechazar exige comentario; el cliente lo ve y puede elegir "Soy nuevo"', async () => {
    const token = await entrarComoCliente();
    await request(http).put('/api/portal/perfil').set(conToken(token)).send(perfilValido).expect(200);
    await request(http).post('/api/portal/vinculo').set(conToken(token)).send({ yaCompro: true }).expect(200);
    const admin = await tokenAdmin();
    const id = ctx.db.solicitudVinculo.filas[0]!.id;
    const sin = await request(http).post(`/api/vinculos/${id}/rechazar`).set(conToken(admin)).send({ comentario: '' }).expect(400);
    expect(sin.body.message).toBe('Escribe un comentario para el cliente');
    await request(http).post(`/api/vinculos/${id}/rechazar`).set(conToken(admin)).send({ comentario: 'No encontramos tu tienda' }).expect(200);

    const perfil = await request(http).get('/api/portal/perfil').set(conToken(token)).expect(200);
    expect(perfil.body.vinculo).toEqual({ estado: 'RECHAZADA', comentarioAdmin: 'No encontramos tu tienda' });
    const nuevo = await request(http).post('/api/portal/vinculo').set(conToken(token)).send({ yaCompro: false }).expect(200);
    expect(nuevo.body).toEqual({ estado: 'VINCULADO' });
  });

  it('cuentas del portal: lista y desactivar quita el acceso al instante', async () => {
    const token = await entrarComoCliente();
    await request(http).put('/api/portal/perfil').set(conToken(token)).send(perfilValido).expect(200);
    const admin = await tokenAdmin();
    const lista = await request(http).get('/api/cuentas-portal?buscar=rosa').set(conToken(admin)).expect(200);
    expect(lista.body).toEqual([
      { usuarioId: expect.any(Number), nombre: 'Rosa Mamani', correo: 'rosa@gmail.com', nombreTienda: 'Tienda Rosita', activo: true, vinculo: 'SIN_CLIENTE', clienteId: null },
    ]);
    const usuarioId = lista.body[0].usuarioId as number;
    await request(http).patch(`/api/cuentas-portal/${usuarioId}`).set(conToken(admin)).send({ activo: false }).expect(200);
    const r = await request(http).get('/api/portal/perfil').set(conToken(token)).expect(401);
    expect(r.body.message).toBe('Tu usuario fue desactivado');
    const otra = await callback(await iniciar());
    expect(otra.fragmento.get('error')).toBe('desactivado');
    // Solo cuentas del portal: un cajero no se toca desde aquí.
    await request(http).patch(`/api/cuentas-portal/${ctx.cajeroId}`).set(conToken(admin)).send({ activo: false }).expect(404);
  });
});

describe('Permisos (SPEC-009 §4.2)', () => {
  interface Ruta {
    metodo: 'get' | 'post' | 'put' | 'delete' | 'patch';
    ruta: string;
    publico: boolean;
    roles: string[] | undefined;
  }
  const METODOS: Partial<Record<RequestMethod, Ruta['metodo']>> = {
    [RequestMethod.GET]: 'get',
    [RequestMethod.POST]: 'post',
    [RequestMethod.PUT]: 'put',
    [RequestMethod.DELETE]: 'delete',
    [RequestMethod.PATCH]: 'patch',
  };

  function rutas(): Ruta[] {
    const lista: Ruta[] = [];
    for (const modulo of ctx.app.get(ModulesContainer).values()) {
      for (const envoltura of modulo.controllers.values()) {
        const clase = envoltura.metatype as (new (...args: unknown[]) => unknown) | null;
        if (!clase) continue;
        const base = (Reflect.getMetadata(PATH_METADATA, clase) as string | undefined) ?? '';
        for (const nombre of Object.getOwnPropertyNames(clase.prototype)) {
          const metodo = (clase.prototype as Record<string, unknown>)[nombre];
          if (typeof metodo !== 'function' || nombre === 'constructor') continue;
          const camino = Reflect.getMetadata(PATH_METADATA, metodo) as string | undefined;
          if (camino === undefined) continue;
          const verbo = METODOS[Reflect.getMetadata(METHOD_METADATA, metodo) as RequestMethod];
          if (!verbo) continue;
          const ruta = '/api/' + [base, camino].filter((p) => p && p !== '/').join('/').replace(/:\w+/g, '1');
          lista.push({
            metodo: verbo,
            ruta,
            publico: !!(Reflect.getMetadata(CLAVE_PUBLICO, metodo) ?? Reflect.getMetadata(CLAVE_PUBLICO, clase)),
            roles: (Reflect.getMetadata(CLAVE_ROLES, metodo) ?? Reflect.getMetadata(CLAVE_ROLES, clase)) as string[] | undefined,
          });
        }
      }
    }
    return lista;
  }

  it('todo endpoint tiene @Publico o @Roles (única excepción: GET /api/auth/yo)', () => {
    const lista = rutas();
    expect(lista.length).toBeGreaterThan(30);
    const sinPermiso = lista.filter((r) => !r.publico && !r.roles?.length && !(r.metodo === 'get' && r.ruta === '/api/auth/yo'));
    expect(sinPermiso).toEqual([]);
  });

  it('un CLIENTE recibe 403 en todos los endpoints de caja y admin', async () => {
    const token = await entrarComoCliente();
    const prohibidas = rutas().filter((r) => !r.publico && r.roles && !r.roles.includes('CLIENTE'));
    expect(prohibidas.length).toBeGreaterThan(30);
    for (const r of prohibidas) {
      const res = await request(http)[r.metodo](r.ruta).set(conToken(token)).send({});
      expect({ ruta: `${r.metodo.toUpperCase()} ${r.ruta}`, status: res.status }).toEqual({ ruta: `${r.metodo.toUpperCase()} ${r.ruta}`, status: 403 });
    }
  });

  it('cajero y admin no usan el portal; el cliente no usa vínculos', async () => {
    await request(http).get('/api/portal/perfil').set(conToken(await tokenCajero())).expect(403);
    await request(http).get('/api/portal/perfil').set(conToken(await tokenAdmin())).expect(403);
    await request(http).get('/api/vinculos').set(conToken(await entrarComoCliente())).expect(403);
  });
});

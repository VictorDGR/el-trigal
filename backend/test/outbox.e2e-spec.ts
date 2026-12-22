import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { ResultadoEnvio } from '../src/outbox/cliente-make';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';

/** SPEC-013: outbox a Make.com, eventos y panel de automatización. */

const llamadas: { url: string; secreto: string; clave: string; cuerpo: unknown }[] = [];
let respuesta: ResultadoEnvio = { ok: true, status: 200, error: null, cuerpo: 'ok' };
const make = {
  enviar: async (url: string, secreto: string, clave: string, cuerpo: unknown) => {
    llamadas.push({ url, secreto, clave, cuerpo });
    return respuesta;
  },
};

let ctx: Contexto;
let http: App;
let admin: string;
let cajero: string;

beforeEach(async () => {
  llamadas.length = 0;
  respuesta = { ok: true, status: 200, error: null, cuerpo: 'ok' };
  process.env.MAKE_WEBHOOK_URL = 'https://hook.make.test/abc';
  process.env.MAKE_WEBHOOK_SECRET = 'secreto-make';
  process.env.TAREAS_SECRET = 'secreto-tareas';
  ctx = await crearAppDePrueba({ clienteMake: make });
  http = ctx.app.getHttpServer() as App;
  admin = (await request(http).post('/api/auth/admin').send({ usuario: 'admin', password: ADMIN_PASSWORD }).expect(200)).body.token as string;
  cajero = (await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO }).expect(200)).body.token as string;
});
afterEach(async () => {
  await ctx.app.close();
  delete process.env.MAKE_WEBHOOK_URL;
  delete process.env.MAKE_WEBHOOK_SECRET;
  delete process.env.TAREAS_SECRET;
});

const como = (token: string) => ({
  get: (url: string) => request(http).get(url).set('Authorization', `Bearer ${token}`),
  post: (url: string, cuerpo: object = {}) => request(http).post(url).set('Authorization', `Bearer ${token}`).send(cuerpo),
  patch: (url: string, cuerpo: object = {}) => request(http).patch(url).set('Authorization', `Bearer ${token}`).send(cuerpo),
});
const tarea = () => request(http).post('/api/tareas/outbox').set('Authorization', 'Bearer secreto-tareas');
const envios = (tipo?: string) => ctx.db.envioExterno.filas.filter((e) => !tipo || e.tipo === tipo);
const payload = (e: object) => (e as { payload?: unknown }).payload as Record<string, unknown>;

async function cerrarTurno(contado: number, observacion?: string) {
  await como(cajero).post('/api/turnos/abrir', { efectivoInicialCentavos: 10000 }).expect(201);
  await como(cajero).post('/api/ventas', { lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 }], clienteId: null, metodoPago: 'EFECTIVO' }).expect(201); // Bs 8
  await como(cajero).post('/api/turnos/cerrar', { efectivoContadoCentavos: contado, ...(observacion ? { observacion } : {}) }).expect(200);
}

describe('Eventos', () => {
  it('cerrar turno crea TURNO_CERRADO con el arqueo; sin descuadre si la diferencia es menor al umbral', async () => {
    await cerrarTurno(10800 - 300); // falta Bs 3 < Bs 5
    expect(envios('DESCUADRE')).toHaveLength(0);
    const [t] = envios('TURNO_CERRADO');
    expect(t).toMatchObject({ claveIdempotencia: expect.stringMatching(/^turno-\d+$/), estado: 'PENDIENTE' });
    expect(payload(t!)).toMatchObject({
      tipo: 'TURNO_CERRADO',
      negocio: 'El Trigal',
      cajero: 'Cajero 1',
      efectivoInicialCentavos: 10000,
      ventasEfectivoCentavos: 800,
      numeroVentas: 1,
      efectivoEsperadoCentavos: 10800,
      efectivoContadoCentavos: 10500,
      diferenciaCentavos: -300,
      tieneObservacion: false,
    });
    expect(payload(t!).generadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-04:00$/);
  });

  it('diferencia ≥ umbral crea además DESCUADRE; la observación NO viaja (M2)', async () => {
    await cerrarTurno(10800 - 600, 'La señora Rosa Mamani 71234567 pagó después');
    const [d] = envios('DESCUADRE');
    expect(payload(d!)).toMatchObject({ resultado: 'falta', umbralCentavos: 500, diferenciaBs: '-Bs 6,00', tieneObservacion: true });
    const todo = JSON.stringify(ctx.db.envioExterno.filas.map((e) => e.payload));
    expect(todo).not.toContain('Rosa');
    expect(todo).not.toContain('71234567');
  });

  it('auditoría: cajero creado, desactivado y PIN cambiado (sin el PIN); precio y vendaje', async () => {
    const c = (await como(admin).post('/api/usuarios/cajeros', { nombre: 'Ana', pin: '4321' }).expect(201)).body;
    await como(admin).patch(`/api/usuarios/cajeros/${c.id}`, { pin: '9876' }).expect(200);
    await como(admin).patch(`/api/usuarios/cajeros/${c.id}`, { activo: false }).expect(200);
    await como(admin).patch(`/api/tipos-pan/${ctx.normalId}`, { precioCentavos: 90 }).expect(200);
    await como(admin).patch(`/api/tipos-pan/${ctx.normalId}`, { vendajePorcentaje: 10 }).expect(200);
    expect(envios('AUDITORIA').map((e) => e.subtipo)).toEqual(['CAJERO_CREADO', 'CAJERO_PIN_CAMBIADO', 'CAJERO_DESACTIVADO', 'PRECIO_CAMBIADO', 'VENDAJE_CAMBIADO']);
    const precio = payload(envios('AUDITORIA')[3]!);
    expect(precio).toMatchObject({ hechoPor: 'Administrador', detalle: { tipoPan: 'Pan normal', antes: 'Bs 0,80', despues: 'Bs 0,90' } });
    expect(payload(envios('AUDITORIA')[4]!).detalle).toEqual({ tipoPan: 'Pan normal', antes: '+15 % de yapa desde Bs 10', despues: '+10 % de yapa desde Bs 10' });
    const todo = JSON.stringify(envios('AUDITORIA').map((e) => e.payload));
    expect(todo).not.toContain('4321');
    expect(todo).not.toContain('9876');
  });

  it('anulación aprobada: venta, monto, quién pidió y quién aprobó, sin el motivo (M2)', async () => {
    await como(cajero).post('/api/turnos/abrir', { efectivoInicialCentavos: 10000 }).expect(201);
    const v = (await como(cajero).post('/api/ventas', { lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 }], clienteId: null, metodoPago: 'QR' }).expect(201)).body;
    const s = (await como(cajero).post(`/api/ventas/${v.id}/solicitar-anulacion`, { motivo: 'Le cobré a Doña Rosa dos veces' }).expect(201)).body;
    await como(admin).post(`/api/anulaciones/${s.id}/aprobar`, { comentario: 'Ok' }).expect(200);
    const [a] = envios('AUDITORIA');
    expect(a!.subtipo).toBe('ANULACION_APROBADA');
    expect(payload(a!)).toMatchObject({ hechoPor: 'Administrador', detalle: { venta: v.id, montoBs: 'Bs 8,00', pidio: 'Cajero 1' } });
    expect(JSON.stringify(a!.payload)).not.toContain('Rosa');
  });

  it('cliente vinculado: solo "Cliente #ID", por los dos caminos (M10)', async () => {
    const u = ctx.db.usuario.agregar({ nombre: 'Rosa Mamani', rol: 'CLIENTE', googleSub: 'sub-r', correo: 'rosa@gmail.com' });
    const token = await ctx.app.get(JwtService).signAsync({ sub: u.id, rol: 'CLIENTE', via: 'google' }, { expiresIn: 3600 });
    await request(http).put('/api/portal/perfil').set('Authorization', `Bearer ${token}`).send({ nombre: 'Rosa Mamani', celular: '71234567', nombreTienda: 'Tienda Rosita' }).expect(200);
    await request(http).post('/api/portal/vinculo').set('Authorization', `Bearer ${token}`).send({ yaCompro: false }).expect(200);
    const [a] = envios('AUDITORIA');
    const clienteId = ctx.db.perfilCliente.filas[0]!.clienteId as number;
    expect(payload(a!)).toMatchObject({ subtipo: 'CLIENTE_VINCULADO', hechoPor: 'Portal del cliente', detalle: { cliente: `Cliente #${clienteId}`, como: 'CLIENTE_NUEVO' } });
    const todo = JSON.stringify(a!.payload);
    for (const dato of ['Rosa', '71234567', 'rosa@gmail.com', 'Tienda Rosita']) expect(todo).not.toContain(dato);
  });
});

describe('Vínculo aprobado por el admin', () => {
  it('CLIENTE_VINCULADO con como APROBADO_POR_ADMIN y solo el alias', async () => {
    const u = ctx.db.usuario.agregar({ nombre: 'Ana Choque', rol: 'CLIENTE', googleSub: 'sub-a', correo: 'ana@gmail.com' });
    const token = await ctx.app.get(JwtService).signAsync({ sub: u.id, rol: 'CLIENTE', via: 'google' }, { expiresIn: 3600 });
    const existente = ctx.db.cliente.agregar({ nombre: 'Ana Choque', celular: '61234567', creadoPorId: ctx.adminId });
    await request(http).put('/api/portal/perfil').set('Authorization', `Bearer ${token}`).send({ nombre: 'Ana Choque', celular: '61234567', nombreTienda: 'Tienda Ana' }).expect(200);
    await request(http).post('/api/portal/vinculo').set('Authorization', `Bearer ${token}`).send({ yaCompro: true }).expect(200);
    const solicitud = ctx.db.solicitudVinculo.filas[0]!.id;
    await como(admin).post(`/api/vinculos/${solicitud}/aprobar`, { clienteId: existente.id }).expect(200);
    const [a] = envios('AUDITORIA');
    expect(payload(a!)).toMatchObject({ hechoPor: 'Administrador', detalle: { cliente: `Cliente #${existente.id}`, como: 'APROBADO_POR_ADMIN' } });
    expect(JSON.stringify(a!.payload)).not.toContain('Ana');
  });
});

describe('Envío con reintentos (tarea)', () => {
  it('sin el secreto → 401; sin MAKE_WEBHOOK_URL → no envía y queda pendiente', async () => {
    expect((await request(http).post('/api/tareas/outbox').set('Authorization', 'Bearer otro').expect(401)).body.message).toBe('Tarea no autorizada');
    await cerrarTurno(10800);
    delete process.env.MAKE_WEBHOOK_URL;
    expect((await tarea().expect(200)).body).toMatchObject({ configurado: false, enviados: 0 });
    expect(envios()[0]!.estado).toBe('PENDIENTE');
  });

  it('2xx → ENVIADO con los encabezados de idempotencia y secreto', async () => {
    await cerrarTurno(10800);
    expect((await tarea().expect(200)).body).toMatchObject({ enviados: 1 });
    expect(llamadas[0]).toMatchObject({ url: 'https://hook.make.test/abc', secreto: 'secreto-make', clave: expect.stringMatching(/^turno-/) });
    expect(envios()[0]).toMatchObject({ estado: 'ENVIADO', intentos: 1, codigoRespuesta: 200 });
    expect((await tarea().expect(200)).body.enviados).toBe(0); // no se reenvía
  });

  it('Make caído: la caja sigue; esperas 1, 5, 15, 60, 180, 360 min y FALLIDO tras 7 envíos (M3)', async () => {
    respuesta = { ok: false, status: 500, error: 'Make respondió 500' };
    await cerrarTurno(10800); // la caja funciona igual
    const esperas: number[] = [];
    for (let i = 0; i < 7; i++) {
      await tarea().expect(200);
      const e = envios()[0]!;
      if (e.estado === 'FALLIDO') break;
      const espera = Math.round(((e.siguienteIntento as Date).getTime() - ctx.reloj.ahora().getTime()) / 60_000);
      esperas.push(espera);
      ctx.reloj.avanzarMinutos(espera);
      // Antes de la hora, no se reintenta
    }
    expect(esperas).toEqual([1, 5, 15, 60, 180, 360]);
    expect(envios()[0]).toMatchObject({ estado: 'FALLIDO', intentos: 7, ultimoError: 'Make respondió 500' });
    expect(llamadas).toHaveLength(7);
  });

  it('SPEC-013 §4.1: un 200 "Accepted" (o vacío) no cuenta como enviado y se reintenta; "ok" sí', async () => {
    respuesta = { ok: true, status: 200, error: null, cuerpo: 'Accepted' };
    await cerrarTurno(10800);
    expect((await tarea().expect(200)).body).toMatchObject({ enviados: 0, reintentar: 1 });
    expect(envios()[0]).toMatchObject({ estado: 'PENDIENTE', intentos: 1, codigoRespuesta: 200, ultimoError: 'Make respondió 200 "Accepted" sin confirmar: el escenario no lo procesó' });
    ctx.reloj.avanzarMinutos(1);
    respuesta = { ok: true, status: 200, error: null, cuerpo: '' };
    expect((await tarea().expect(200)).body).toMatchObject({ enviados: 0, reintentar: 1 });
    ctx.reloj.avanzarMinutos(5);
    respuesta = { ok: true, status: 200, error: null, cuerpo: ' ok\n' };
    expect((await tarea().expect(200)).body).toMatchObject({ enviados: 1 });
    expect(envios()[0]).toMatchObject({ estado: 'ENVIADO', intentos: 3, ultimoError: null });
  });

  it('dos ejecuciones a la vez no envían el mismo evento dos veces (M8)', async () => {
    await cerrarTurno(10800);
    await Promise.all([tarea().expect(200), tarea().expect(200)]);
    expect(llamadas).toHaveLength(1);
  });
});

describe('Panel de automatización', () => {
  it('lista con uso del mes; reintentar un FALLIDO; prueba de conexión', async () => {
    respuesta = { ok: false, status: null, error: 'Sin conexión con Make' };
    await cerrarTurno(10800);
    for (let i = 0; i < 7; i++) {
      await tarea();
      ctx.reloj.avanzarMinutos(400);
    }
    const lista = await como(admin).get('/api/admin/envios').expect(200);
    expect(lista.body).toMatchObject({ configurado: true, fallidos: 1, enviadosEsteMes: 0 });
    const id = lista.body.envios[0].id as number;
    respuesta = { ok: true, status: 200, error: null, cuerpo: 'ok' };
    expect((await como(admin).post(`/api/admin/envios/${id}/reintentar`).expect(200)).body.estado).toBe('PENDIENTE');
    await tarea().expect(200);
    expect(envios()[0]!.estado).toBe('ENVIADO');
    expect((await como(admin).post(`/api/admin/envios/${id}/reintentar`).expect(409)).body.message).toBe('Solo se reintentan envíos fallidos o pendientes');
    const prueba = await como(admin).post('/api/admin/envios/prueba').expect(200);
    expect(prueba.body).toMatchObject({ ok: true, codigoRespuesta: 200 });
    expect((await como(admin).get('/api/admin/envios?tipo=PRUEBA').expect(200)).body.envios).toHaveLength(1);
  });

  it('prueba sin configurar avisa; configuración valida; cajero sin acceso', async () => {
    delete process.env.MAKE_WEBHOOK_URL;
    expect((await como(admin).post('/api/admin/envios/prueba').expect(200)).body).toMatchObject({ ok: false, mensaje: 'Automatización sin configurar: falta MAKE_WEBHOOK_URL en backend/.env' });
    const cfg = (await como(admin).get('/api/admin/automatizacion').expect(200)).body;
    expect(cfg).toEqual({ umbralDescuadreCentavos: 500, horaCierre: '20:00', cierreAutomaticoActivo: true, horaCierreForzado: '23:30', minutosEntreResumenes: 15, maxResumenesParcialesPorDia: 2 });
    expect((await como(admin).patch('/api/admin/automatizacion', { ...cfg, horaCierre: '8pm' }).expect(400)).body.message).toBe('Hora inválida (usa HH:MM)');
    await como(admin).patch('/api/admin/automatizacion', { ...cfg, umbralDescuadreCentavos: 200 }).expect(200);
    await cerrarTurno(10800 - 300); // Bs 3 ≥ nuevo umbral Bs 2
    expect(envios('DESCUADRE')).toHaveLength(1);
    await como(cajero).get('/api/admin/envios').expect(403);
  });
});

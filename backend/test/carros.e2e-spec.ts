import request from 'supertest';
import type { App } from 'supertest/types';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';

let ctx: Contexto;
let http: App;
let tokenCajero: string;
let tokenAdmin: string;

beforeEach(async () => {
  ctx = await crearAppDePrueba(); // reloj: 2026-12-19 12:00 UTC = 08:00 en La Paz
  http = ctx.app.getHttpServer() as App;
  tokenCajero = (await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO })).body.token;
  tokenAdmin = (await request(http).post('/api/auth/admin').send({ usuario: 'admin', password: ADMIN_PASSWORD })).body.token;
});
afterEach(async () => ctx.app.close());

const como = (token: string) => ({
  get: (ruta: string) => request(http).get(ruta).set('Authorization', `Bearer ${token}`),
  post: (ruta: string, cuerpo: object) => request(http).post(ruta).set('Authorization', `Bearer ${token}`).send(cuerpo),
  patch: (ruta: string, cuerpo: object) => request(http).patch(ruta).set('Authorization', `Bearer ${token}`).send(cuerpo),
  delete: (ruta: string) => request(http).delete(ruta).set('Authorization', `Bearer ${token}`),
});
const cajero = () => como(tokenCajero);
const admin = () => como(tokenAdmin);

const carro = (extra: object = {}) => ({
  fecha: '2026-12-19',
  tipoPanId: ctx.normalId,
  latasCompletas: 7,
  panesPorLata: 20,
  panesUltimaLata: 10,
  ...extra,
});

describe('Registrar carros', () => {
  it('carro con última lata incompleta suma bien (7 × 20 + 10 = 150) y guarda quién lo registró', async () => {
    const r = await cajero().post('/api/carros', carro()).expect(201);
    expect(r.body).toMatchObject({
      fecha: '2026-12-19',
      numeroDelDia: 1,
      tipoPanNombre: 'Pan normal',
      latasCompletas: 7,
      panesPorLata: 20,
      panesUltimaLata: 10,
      totalPanes: 150,
      registradoPorNombre: 'Cajero 1',
    });
  });

  it('ignora un total enviado por el cliente: el backend lo calcula', async () => {
    const r = await cajero().post('/api/carros', { ...carro(), totalPanes: 9999 }).expect(201);
    expect(r.body.totalPanes).toBe(150);
  });

  it('panes por lata editable (hamburguesa con 20 por lata)', async () => {
    const r = await cajero().post('/api/carros', carro({ tipoPanId: ctx.hamburguesaId, latasCompletas: 5, panesPorLata: 20, panesUltimaLata: 0 })).expect(201);
    expect(r.body.totalPanes).toBe(100);
  });

  it('numeración 1, 2, 3… por fecha (todos los tipos), sin duplicados, y empieza de nuevo cada día', async () => {
    const numeros = [];
    for (const tipo of [ctx.normalId, ctx.hamburguesaId, ctx.normalId]) {
      numeros.push((await cajero().post('/api/carros', carro({ tipoPanId: tipo })).expect(201)).body.numeroDelDia);
    }
    expect(numeros).toEqual([1, 2, 3]);
    expect((await cajero().post('/api/carros', carro({ fecha: '2026-12-18' })).expect(201)).body.numeroDelDia).toBe(1);
    expect((await cajero().post('/api/carros', carro()).expect(201)).body.numeroDelDia).toBe(4);
  });

  it('el número se asigna con candado dentro de la transacción', async () => {
    const antes = ctx.db.candadosPedidos;
    await cajero().post('/api/carros', carro()).expect(201);
    expect(ctx.db.candadosPedidos).toBe(antes + 1);
  });

  it.each([
    [{ panesUltimaLata: 20 }, 'La última lata debe tener menos panes que una lata completa'],
    [{ latasCompletas: 0, panesUltimaLata: 0 }, 'El carro debe tener al menos 1 pan'],
    [{ fecha: '2026-12-20' }, 'No puedes registrar carros de una fecha futura'],
    [{ tipoPanId: 99 }, 'Tipo de pan no disponible'],
    [{ panesPorLata: 0 }, 'Los panes por lata deben ser al menos 1'],
  ])('rechaza %o (400)', async (cambio, mensaje) => {
    const r = await cajero().post('/api/carros', carro(cambio)).expect(400);
    expect(r.body.message).toBe(mensaje);
    expect(ctx.db.carro.filas).toHaveLength(0);
  });

  it('el admin también puede registrar', async () => {
    const r = await admin().post('/api/carros', carro()).expect(201);
    expect(r.body.registradoPorNombre).toBe('Administrador');
  });

  it('GET /api/carros: los del día pedido, en orden; sin fecha usa hoy (La Paz)', async () => {
    await cajero().post('/api/carros', carro()).expect(201);
    await cajero().post('/api/carros', carro({ tipoPanId: ctx.hamburguesaId, panesPorLata: 18, latasCompletas: 2, panesUltimaLata: 0 })).expect(201);
    await cajero().post('/api/carros', carro({ fecha: '2026-12-18' })).expect(201);
    const hoy = (await cajero().get('/api/carros').expect(200)).body;
    expect(hoy.map((c: { numeroDelDia: number; totalPanes: number }) => [c.numeroDelDia, c.totalPanes])).toEqual([
      [1, 150],
      [2, 36],
    ]);
    expect((await cajero().get('/api/carros?fecha=2026-12-18')).body).toHaveLength(1);
    expect((await cajero().get('/api/carros?fecha=18-12-2026').expect(400)).body.message).toBe('La fecha debe tener el formato AAAA-MM-DD');
  });
});

describe('Corrección y eliminación (admin)', () => {
  it('el cajero no puede corregir ni eliminar (403)', async () => {
    const c = (await cajero().post('/api/carros', carro()).expect(201)).body;
    await cajero().patch(`/api/carros/${c.id}`, { latasCompletas: 1 }).expect(403);
    await cajero().delete(`/api/carros/${c.id}`).expect(403);
  });

  it('PATCH recalcula el total y valida contra los datos actuales', async () => {
    const c = (await cajero().post('/api/carros', carro()).expect(201)).body;
    const r = await admin().patch(`/api/carros/${c.id}`, { latasCompletas: 8, panesUltimaLata: 0 }).expect(200);
    expect(r.body).toMatchObject({ numeroDelDia: 1, latasCompletas: 8, panesUltimaLata: 0, totalPanes: 160 });
    // panesPorLata 10 con última lata 0 → ok; con última lata 10 (actual sería 0) → ok; pero 5 con última 8 → error
    await admin().patch(`/api/carros/${c.id}`, { panesUltimaLata: 8 }).expect(200);
    const mal = await admin().patch(`/api/carros/${c.id}`, { panesPorLata: 5 }).expect(400);
    expect(mal.body.message).toBe('La última lata debe tener menos panes que una lata completa');
  });

  it('DELETE elimina sin renumerar; el siguiente número es el mayor + 1', async () => {
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push((await cajero().post('/api/carros', carro()).expect(201)).body.id);
    expect((await admin().delete(`/api/carros/${ids[1]}`).expect(200)).body).toEqual({ ok: true });
    const quedan = (await cajero().get('/api/carros')).body.map((c: { numeroDelDia: number }) => c.numeroDelDia);
    expect(quedan).toEqual([1, 3]);
    expect((await cajero().post('/api/carros', carro()).expect(201)).body.numeroDelDia).toBe(4);
  });

  it('carro inexistente → 404', async () => {
    expect((await admin().patch('/api/carros/999', { latasCompletas: 1 }).expect(404)).body.message).toBe('Carro no encontrado');
    await admin().delete('/api/carros/abc').expect(404);
  });
});

describe('Stock del día', () => {
  const vender = (lineas: object[]) => cajero().post('/api/ventas', { lineas, metodoPago: 'EFECTIVO' }).expect(201);

  beforeEach(async () => {
    await cajero().post('/api/turnos/abrir', { efectivoInicialCentavos: 0 }).expect(201);
  });

  it('600 panes en carros y una venta de 500 + 75 vendaje → stock 25', async () => {
    await cajero().post('/api/carros', carro({ latasCompletas: 30, panesUltimaLata: 0 })).expect(201); // 600
    const v = await vender([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 500 }]);
    expect(v.body.lineas[0]).toMatchObject({ panesPagados: 500, panesVendaje: 75, panesEntregados: 575 });
    const s = (await cajero().get('/api/stock').expect(200)).body;
    expect(s.fecha).toBe('2026-12-19');
    expect(s.tipos[0]).toEqual({ tipoPanId: ctx.normalId, nombre: 'Pan normal', producido: 600, entregado: 575, queda: 25 });
    expect(s.tipos[1]).toMatchObject({ nombre: 'Pan hamburguesa', producido: 0, entregado: 0, queda: 0 });
  });

  it('una venta anulada devuelve sus panes al stock del día', async () => {
    await cajero().post('/api/carros', carro({ latasCompletas: 30, panesUltimaLata: 0 })).expect(201);
    const v = await vender([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 500 }]);
    ctx.db.venta.buscar(v.body.id).estado = 'ANULADA'; // la anulación en sí es de SPEC-006
    expect((await cajero().get('/api/stock')).body.tipos[0]).toMatchObject({ entregado: 0, queda: 600 });
  });

  it('puede quedar negativo y no bloquea ventas', async () => {
    await cajero().post('/api/carros', carro({ tipoPanId: ctx.hamburguesaId, latasCompletas: 1, panesPorLata: 18, panesUltimaLata: 0 })).expect(201);
    await vender([{ tipoPanId: ctx.hamburguesaId, modo: 'CANTIDAD', valor: 30 }]);
    expect((await cajero().get('/api/stock')).body.tipos[1]).toMatchObject({ producido: 18, entregado: 30, queda: -12 });
  });

  it('el stock de ayer no afecta el de hoy', async () => {
    await cajero().post('/api/carros', carro({ fecha: '2026-12-18', latasCompletas: 50, panesUltimaLata: 0 })).expect(201); // ayer: 1000
    ctx.reloj.fijar('2026-12-19T03:30:00Z'); // 18/12 23:30 en La Paz → venta de AYER
    await vender([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 100 }]);
    ctx.reloj.fijar('2026-12-19T12:00:00Z'); // hoy
    await cajero().post('/api/carros', carro({ latasCompletas: 10, panesUltimaLata: 0 })).expect(201); // hoy: 200
    await vender([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 }]);

    expect((await cajero().get('/api/stock')).body.tipos[0]).toMatchObject({ producido: 200, entregado: 10, queda: 190 });
    expect((await cajero().get('/api/stock?fecha=2026-12-18')).body.tipos[0]).toMatchObject({ producido: 1000, entregado: 115, queda: 885 });
  });
});

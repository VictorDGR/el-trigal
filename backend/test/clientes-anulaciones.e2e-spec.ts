import request from 'supertest';
import type { App } from 'supertest/types';
import * as argon2 from 'argon2';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';

let ctx: Contexto;
let http: App;
let tokenCajero: string;
let tokenAdmin: string;

beforeEach(async () => {
  ctx = await crearAppDePrueba();
  http = ctx.app.getHttpServer() as App;
  tokenCajero = (await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO })).body.token;
  tokenAdmin = (await request(http).post('/api/auth/admin').send({ usuario: 'admin', password: ADMIN_PASSWORD })).body.token;
});
afterEach(async () => ctx.app.close());

const como = (token: string) => ({
  get: (ruta: string) => request(http).get(ruta).set('Authorization', `Bearer ${token}`),
  post: (ruta: string, cuerpo: object = {}) => request(http).post(ruta).set('Authorization', `Bearer ${token}`).send(cuerpo),
  patch: (ruta: string, cuerpo: object) => request(http).patch(ruta).set('Authorization', `Bearer ${token}`).send(cuerpo),
});
const cajero = () => como(tokenCajero);
const admin = () => como(tokenAdmin);

async function venderNormal(valor: number, extra: object = {}) {
  return (await cajero().post('/api/ventas', { lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor }], metodoPago: 'EFECTIVO', ...extra }).expect(201)).body;
}

describe('Clientes', () => {
  it('cajero crea un cliente (solo nombre obligatorio) y queda registrado quién lo creó', async () => {
    const r = await cajero().post('/api/clientes', { nombre: 'Doña Rosa', celular: '70011122', direccionTienda: 'Calle Bolívar 12' }).expect(201);
    expect(r.body).toEqual({ id: expect.any(Number), nombre: 'Doña Rosa', celular: '70011122', ciNit: null, direccionTienda: 'Calle Bolívar 12' });
    expect(ctx.db.cliente.buscar(r.body.id).creadoPorId).toBe(ctx.cajeroId);
    expect((await cajero().post('/api/clientes', { nombre: ' ' }).expect(400)).body.message).toBe('Escribe el nombre del cliente');
  });

  it('aviso (no bloqueo) si ya existe el celular o el CI/NIT; con forzar se crea igual', async () => {
    await cajero().post('/api/clientes', { nombre: 'Doña Rosa', celular: '70011122', ciNit: '123456' }).expect(201);
    const dup = await cajero().post('/api/clientes', { nombre: 'Rosa M.', celular: '70011122' }).expect(409);
    expect(dup.body).toMatchObject({ statusCode: 409, message: 'Ya existe un cliente con ese celular: Doña Rosa. ¿Usar ese?', existente: { nombre: 'Doña Rosa' } });
    const dupCi = await cajero().post('/api/clientes', { nombre: 'Otro', ciNit: '123456' }).expect(409);
    expect(dupCi.body.message).toBe('Ya existe un cliente con ese CI/NIT: Doña Rosa. ¿Usar ese?');
    await cajero().post('/api/clientes', { nombre: 'Rosa M.', celular: '70011122', forzar: true }).expect(201);
    expect(ctx.db.cliente.filas).toHaveLength(2);
  });

  it('busca por nombre (sin distinguir mayúsculas), celular o CI/NIT; máx. 20', async () => {
    await cajero().post('/api/clientes', { nombre: 'Doña Rosa', celular: '70011122' }).expect(201);
    await cajero().post('/api/clientes', { nombre: 'Tienda Don Pepe', ciNit: '998877' }).expect(201);
    for (let i = 0; i < 25; i++) ctx.db.cliente.agregar({ nombre: `Cliente ${i}`, creadoPorId: ctx.cajeroId });
    const nombres = async (q: string) => (await cajero().get(`/api/clientes?q=${encodeURIComponent(q)}`).expect(200)).body.map((c: { nombre: string }) => c.nombre);
    expect(await nombres('rosa')).toEqual(['Doña Rosa']);
    expect(await nombres('7001')).toEqual(['Doña Rosa']);
    expect(await nombres('9988')).toEqual(['Tienda Don Pepe']);
    expect((await cajero().get('/api/clientes?q=cliente')).body).toHaveLength(20);
    expect((await cajero().get('/api/clientes')).body).toHaveLength(20);
  });

  it('editar e historial: solo admin', async () => {
    const c = (await cajero().post('/api/clientes', { nombre: 'Doña Rosa', celular: '70011122' })).body;
    await cajero().patch(`/api/clientes/${c.id}`, { nombre: 'X' }).expect(403);
    await cajero().get(`/api/clientes/${c.id}/historial`).expect(403);
    const r = await admin().patch(`/api/clientes/${c.id}`, { nombre: 'Rosa Mamani', celular: '' }).expect(200);
    expect(r.body).toMatchObject({ nombre: 'Rosa Mamani', celular: null });
    await admin().patch('/api/clientes/999', { nombre: 'X' }).expect(404);
  });

  it('historial: ventas del cliente con totales; las anuladas se ven pero no suman', async () => {
    const c = (await cajero().post('/api/clientes', { nombre: 'Doña Rosa' })).body;
    await cajero().post('/api/turnos/abrir', { efectivoInicialCentavos: 0 }).expect(201);
    const v1 = await venderNormal(100, { clienteId: c.id }); // 8000, 115 panes
    await venderNormal(10, { clienteId: c.id }); // 800, 10 panes
    await venderNormal(50); // sin cliente
    await admin().post(`/api/ventas/${v1.id}/anular`, { motivo: 'Error de cobro' }).expect(200);
    const h = (await admin().get(`/api/clientes/${c.id}/historial`).expect(200)).body;
    expect(h.cliente.nombre).toBe('Doña Rosa');
    expect(h.ventas).toHaveLength(2);
    expect(h).toMatchObject({ ventasValidas: 1, totalCentavos: 800, panesEntregados: 10 });
    expect(h.ventas.find((v: { id: number }) => v.id === v1.id).estado).toBe('ANULADA');
  });

  it('la venta muestra el nombre del cliente', async () => {
    const c = (await cajero().post('/api/clientes', { nombre: 'Doña Rosa' })).body;
    await cajero().post('/api/turnos/abrir', { efectivoInicialCentavos: 0 }).expect(201);
    const v = await venderNormal(10, { clienteId: c.id });
    expect(v).toMatchObject({ clienteNombre: 'Doña Rosa', cajeroNombre: 'Cajero 1', anulacion: null });
  });
});

describe('Anulaciones', () => {
  let venta: { id: number };

  beforeEach(async () => {
    await cajero().post('/api/turnos/abrir', { efectivoInicialCentavos: 10000 }).expect(201);
    await cajero().post('/api/carros', { fecha: '2026-12-19', tipoPanId: ctx.normalId, latasCompletas: 30, panesPorLata: 20 }).expect(201); // 600
    venta = await venderNormal(500); // 40000, 575 panes
  });

  it('el cajero no puede anular directamente (403)', async () => {
    await cajero().post(`/api/ventas/${venta.id}/anular`, { motivo: 'quiero anular' }).expect(403);
    expect(ctx.db.venta.buscar(venta.id).estado).toBe('VALIDA');
  });

  it('flujo completo: solicitar → aprobar; queda quién solicitó, quién aprobó y cuándo', async () => {
    ctx.reloj.fijar('2026-12-19T13:00:00Z');
    const s = (await cajero().post(`/api/ventas/${venta.id}/solicitar-anulacion`, { motivo: 'Cobré dos veces' }).expect(201)).body;
    expect(s).toMatchObject({ estado: 'PENDIENTE', motivo: 'Cobré dos veces', solicitadaPorNombre: 'Cajero 1', creadaEn: '2026-12-19T13:00:00.000Z', resueltaPorNombre: null });
    expect(ctx.db.venta.buscar(venta.id).estado).toBe('VALIDA'); // solicitar no anula

    const pendientes = (await admin().get('/api/anulaciones?estado=PENDIENTE').expect(200)).body;
    expect(pendientes.map((p: { id: number }) => p.id)).toEqual([s.id]);

    ctx.reloj.fijar('2026-12-19T13:30:00Z');
    const a = (await admin().post(`/api/anulaciones/${s.id}/aprobar`, { comentario: 'Ok' }).expect(200)).body;
    expect(a).toMatchObject({
      estado: 'APROBADA',
      solicitadaPorNombre: 'Cajero 1',
      resueltaPorNombre: 'Administrador',
      resueltaEn: '2026-12-19T13:30:00.000Z',
      comentarioAdmin: 'Ok',
    });
    expect(a.venta.estado).toBe('ANULADA');
    expect((await admin().get('/api/anulaciones?estado=PENDIENTE')).body).toHaveLength(0);
  });

  it('una venta anulada desaparece de los totales y del stock, pero sigue visible marcada ANULADA', async () => {
    const antes = (await cajero().get('/api/turnos/actual/resumen')).body;
    expect(antes).toMatchObject({ ventas: 1, totalEfectivoCentavos: 40000, efectivoEsperadoCentavos: 50000 });
    expect((await cajero().get('/api/stock')).body.tipos[0]).toMatchObject({ entregado: 575, queda: 25 });

    const s = (await cajero().post(`/api/ventas/${venta.id}/solicitar-anulacion`, { motivo: 'Error' })).body;
    await admin().post(`/api/anulaciones/${s.id}/aprobar`, {}).expect(200);

    expect((await cajero().get('/api/turnos/actual/resumen')).body).toMatchObject({ ventas: 0, totalEfectivoCentavos: 0, efectivoEsperadoCentavos: 10000 });
    expect((await cajero().get('/api/stock')).body.tipos[0]).toMatchObject({ entregado: 0, queda: 600 });
    const lista = (await cajero().get('/api/ventas/turno-actual')).body;
    expect(lista[0]).toMatchObject({ id: venta.id, estado: 'ANULADA', anulacion: { estado: 'APROBADA' } });
    expect(ctx.db.venta.filas).toHaveLength(1); // nunca se borra
  });

  it('rechazar deja la venta VÁLIDA y permite volver a solicitar', async () => {
    const s = (await cajero().post(`/api/ventas/${venta.id}/solicitar-anulacion`, { motivo: 'Error' })).body;
    const r = (await admin().post(`/api/anulaciones/${s.id}/rechazar`, { comentario: 'La venta está bien' }).expect(200)).body;
    expect(r).toMatchObject({ estado: 'RECHAZADA', comentarioAdmin: 'La venta está bien', resueltaPorNombre: 'Administrador' });
    expect(ctx.db.venta.buscar(venta.id).estado).toBe('VALIDA');
    expect((await cajero().get('/api/ventas/turno-actual')).body[0].anulacion).toMatchObject({ estado: 'RECHAZADA', comentarioAdmin: 'La venta está bien' });
    await cajero().post(`/api/ventas/${venta.id}/solicitar-anulacion`, { motivo: 'Otra vez' }).expect(201);
  });

  it('solo una solicitud PENDIENTE por venta; no se resuelve dos veces', async () => {
    const s = (await cajero().post(`/api/ventas/${venta.id}/solicitar-anulacion`, { motivo: 'Error' })).body;
    expect((await cajero().post(`/api/ventas/${venta.id}/solicitar-anulacion`, { motivo: 'Error 2' }).expect(409)).body.message).toBe(
      'Ya hay una solicitud pendiente para esta venta',
    );
    await admin().post(`/api/anulaciones/${s.id}/aprobar`, {}).expect(200);
    expect((await admin().post(`/api/anulaciones/${s.id}/rechazar`, {}).expect(409)).body.message).toBe('La solicitud ya fue resuelta');
    expect((await cajero().post(`/api/ventas/${venta.id}/solicitar-anulacion`, { motivo: 'Error 3' }).expect(409)).body.message).toBe(
      'La venta ya está anulada',
    );
  });

  it('motivo obligatorio; solo ventas propias', async () => {
    expect((await cajero().post(`/api/ventas/${venta.id}/solicitar-anulacion`, { motivo: '' }).expect(400)).body.message).toBe(
      'Escribe el motivo (al menos 3 letras)',
    );
    const otro = ctx.db.agregar({ nombre: 'Ana', rol: 'CAJERO', pinHash: await argon2.hash('1111') });
    const tokenOtro = (await request(http).post('/api/auth/pin').send({ cajeroId: otro.id, pin: '1111' })).body.token;
    const r = await request(http).post(`/api/ventas/${venta.id}/solicitar-anulacion`).set('Authorization', `Bearer ${tokenOtro}`).send({ motivo: 'No es mía' }).expect(404);
    expect(r.body.message).toBe('Venta no encontrada');
    await cajero().post('/api/ventas/999/solicitar-anulacion', { motivo: 'No existe' }).expect(404);
  });

  it('anulación directa del admin: queda como solicitud aprobada por él mismo', async () => {
    const r = (await admin().post(`/api/ventas/${venta.id}/anular`, { motivo: 'Venta de prueba' }).expect(200)).body;
    expect(r).toMatchObject({ estado: 'APROBADA', motivo: 'Venta de prueba', solicitadaPorNombre: 'Administrador', resueltaPorNombre: 'Administrador' });
    expect(r.resueltaEn).not.toBeNull();
    expect(ctx.db.venta.buscar(venta.id).estado).toBe('ANULADA');
    expect((await admin().post(`/api/ventas/${venta.id}/anular`, { motivo: 'Otra vez' }).expect(409)).body.message).toBe('La venta ya está anulada');
    expect((await admin().post('/api/ventas/abc/anular', { motivo: 'xxx' }).expect(404)).body.message).toBe('Venta no encontrada');
  });

  it('anulación directa con una solicitud pendiente: aprueba esa (queda el cajero que la pidió)', async () => {
    const s = (await cajero().post(`/api/ventas/${venta.id}/solicitar-anulacion`, { motivo: 'Cobré de más' })).body;
    const r = (await admin().post(`/api/ventas/${venta.id}/anular`, { motivo: 'Confirmado' }).expect(200)).body;
    expect(r).toMatchObject({ id: s.id, estado: 'APROBADA', solicitadaPorNombre: 'Cajero 1', resueltaPorNombre: 'Administrador', comentarioAdmin: 'Confirmado' });
    expect(ctx.db.solicitudAnulacion.filas).toHaveLength(1);
  });

  it('historial de anulaciones y ventas por fecha (admin)', async () => {
    const s = (await cajero().post(`/api/ventas/${venta.id}/solicitar-anulacion`, { motivo: 'Error' })).body;
    await admin().post(`/api/anulaciones/${s.id}/rechazar`, {}).expect(200);
    const v2 = await venderNormal(10);
    await admin().post(`/api/ventas/${v2.id}/anular`, { motivo: 'Prueba' }).expect(200);
    expect((await admin().get('/api/anulaciones').expect(200)).body.map((x: { estado: string }) => x.estado).sort()).toEqual(['APROBADA', 'RECHAZADA']);
    await cajero().get('/api/anulaciones').expect(403);

    const ventas = (await admin().get('/api/ventas?fecha=2026-12-19').expect(200)).body;
    expect(ventas.map((v: { id: number; estado: string }) => [v.id, v.estado])).toEqual([
      [v2.id, 'ANULADA'],
      [venta.id, 'VALIDA'],
    ]);
    expect(ventas[1]).toMatchObject({ cajeroNombre: 'Cajero 1', clienteNombre: null });
    expect((await admin().get('/api/ventas?fecha=2026-12-18')).body).toHaveLength(0);
    await cajero().get('/api/ventas?fecha=2026-12-19').expect(403);
  });

  it('las resoluciones usan el candado por venta', async () => {
    const antes = ctx.db.candadosPedidos;
    const s = (await cajero().post(`/api/ventas/${venta.id}/solicitar-anulacion`, { motivo: 'Error' })).body;
    await admin().post(`/api/anulaciones/${s.id}/aprobar`, {}).expect(200);
    expect(ctx.db.candadosPedidos).toBe(antes + 2);
  });
});

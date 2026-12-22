import request from 'supertest';
import type { App } from 'supertest/types';
import * as argon2 from 'argon2';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';
import { TurnosService } from '../src/turnos/turnos.service';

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
});
const cajero = () => como(tokenCajero);
const admin = () => como(tokenAdmin);

/** Registra ventas directamente en la base falsa (el endpoint de ventas es de SPEC-004). */
function agregarVenta(turnoId: number, metodoPago: 'EFECTIVO' | 'QR', totalCentavos: number, estado: 'VALIDA' | 'ANULADA' = 'VALIDA') {
  ctx.db.venta.agregar({ turnoId, cajeroId: ctx.cajeroId, metodoPago, totalCentavos, estado });
}

describe('Abrir turno', () => {
  it('sin turno, GET /api/turnos/actual devuelve null', async () => {
    const r = await cajero().get('/api/turnos/actual').expect(200);
    expect(r.body).toBeNull();
  });

  it('abre con efectivo inicial y queda como turno actual', async () => {
    const r = await cajero().post('/api/turnos/abrir', { efectivoInicialCentavos: 20000 }).expect(201);
    expect(r.body).toMatchObject({ cajeroId: ctx.cajeroId, estado: 'ABIERTO', efectivoInicialCentavos: 20000, cerradoEn: null });
    expect(r.body.abiertoEn).toBe('2026-12-19T12:00:00.000Z');
    expect((await cajero().get('/api/turnos/actual')).body.id).toBe(r.body.id);
  });

  it('un cajero tiene como máximo un turno abierto (409)', async () => {
    await cajero().post('/api/turnos/abrir', { efectivoInicialCentavos: 0 }).expect(201);
    const r = await cajero().post('/api/turnos/abrir', { efectivoInicialCentavos: 0 }).expect(409);
    expect(r.body).toEqual({ statusCode: 409, message: 'Ya tienes un turno abierto' });
    expect(ctx.db.turno.filas).toHaveLength(1);
  });

  it('abrir y cerrar usan el candado por cajero', async () => {
    await cajero().post('/api/turnos/abrir', { efectivoInicialCentavos: 0 }).expect(201);
    await cajero().post('/api/turnos/cerrar', { efectivoContadoCentavos: 0 }).expect(200);
    expect(ctx.db.candadosPedidos).toBe(2);
  });

  it.each([
    [{ efectivoInicialCentavos: -1 }, 'El efectivo inicial no puede ser negativo'],
    [{ efectivoInicialCentavos: 10.5 }, 'El efectivo inicial debe estar en centavos enteros'],
    [{}, 'El efectivo inicial debe ser un número'],
  ])('rechaza %o (400)', async (cuerpo, mensaje) => {
    const r = await cajero().post('/api/turnos/abrir', cuerpo).expect(400);
    expect(r.body.message).toBe(mensaje);
  });

  it('el admin no puede abrir turno (403)', async () => {
    await admin().post('/api/turnos/abrir', { efectivoInicialCentavos: 0 }).expect(403);
  });
});

describe('No se puede vender sin turno abierto', () => {
  it('exigirTurnoAbierto rechaza con 409 "No tienes un turno abierto" si no hay turno', async () => {
    const servicio = ctx.app.get(TurnosService);
    await expect(servicio.exigirTurnoAbierto(ctx.cajeroId)).rejects.toMatchObject({
      status: 409,
      message: 'No tienes un turno abierto',
    });
  });

  it('exigirTurnoAbierto devuelve el turno cuando está abierto, y vuelve a rechazar tras cerrarlo', async () => {
    const servicio = ctx.app.get(TurnosService);
    const abierto = (await cajero().post('/api/turnos/abrir', { efectivoInicialCentavos: 0 })).body;
    expect((await servicio.exigirTurnoAbierto(ctx.cajeroId)).id).toBe(abierto.id);
    await cajero().post('/api/turnos/cerrar', { efectivoContadoCentavos: 0 }).expect(200);
    await expect(servicio.exigirTurnoAbierto(ctx.cajeroId)).rejects.toMatchObject({ status: 409 });
  });

  it('resumen y cierre sin turno → 409', async () => {
    expect((await cajero().get('/api/turnos/actual/resumen').expect(409)).body.message).toBe('No tienes un turno abierto');
    expect((await cajero().post('/api/turnos/cerrar', { efectivoContadoCentavos: 0 }).expect(409)).body.message).toBe(
      'No tienes un turno abierto',
    );
  });
});

describe('Resumen y arqueo', () => {
  let turnoId: number;
  beforeEach(async () => {
    turnoId = (await cajero().post('/api/turnos/abrir', { efectivoInicialCentavos: 20000 })).body.id;
    agregarVenta(turnoId, 'EFECTIVO', 8000);
    agregarVenta(turnoId, 'EFECTIVO', 1000);
    agregarVenta(turnoId, 'QR', 4500);
    agregarVenta(turnoId, 'EFECTIVO', 9999, 'ANULADA');
    agregarVenta(999, 'EFECTIVO', 7777); // de otro turno: no cuenta
  });

  it('resumen: ventas válidas, efectivo, QR y esperado (las QR no suman al efectivo)', async () => {
    const r = await cajero().get('/api/turnos/actual/resumen').expect(200);
    expect(r.body).toMatchObject({ ventas: 3, totalEfectivoCentavos: 9000, totalQrCentavos: 4500, efectivoEsperadoCentavos: 29000 });
  });

  it.each([
    ['exacto', 29000, 0],
    ['sobrante', 29550, 550],
    ['faltante', 28000, -1000],
  ])('cierre %s: diferencia = contado − esperado', async (_caso, contado, diferencia) => {
    ctx.reloj.avanzarMinutos(480);
    const r = await cajero().post('/api/turnos/cerrar', { efectivoContadoCentavos: contado, observacion: '  revisado  ' }).expect(200);
    expect(r.body).toMatchObject({
      efectivoEsperadoCentavos: 29000,
      efectivoContadoCentavos: contado,
      diferenciaCentavos: diferencia,
      totalQrCentavos: 4500,
    });
    expect(r.body.turno).toMatchObject({
      estado: 'CERRADO',
      cerradoEn: '2026-12-19T20:00:00.000Z',
      efectivoEsperadoCentavos: 29000,
      efectivoContadoCentavos: contado,
      diferenciaCentavos: diferencia,
      observacionCierre: 'revisado',
    });
    // Ya no hay turno abierto: puede abrir uno nuevo
    expect((await cajero().get('/api/turnos/actual')).body).toBeNull();
    await cajero().post('/api/turnos/abrir', { efectivoInicialCentavos: 0 }).expect(201);
  });

  it('un turno cerrado no se recalcula si después se anula una venta', async () => {
    await cajero().post('/api/turnos/cerrar', { efectivoContadoCentavos: 29000 }).expect(200);
    ctx.db.venta.filas[0]!.estado = 'ANULADA';
    const lista = (await admin().get('/api/turnos')).body;
    expect(lista[0]).toMatchObject({ efectivoEsperadoCentavos: 29000, diferenciaCentavos: 0 });
  });
});

describe('GET /api/turnos (admin)', () => {
  let otroCajeroId: number;

  beforeEach(async () => {
    otroCajeroId = ctx.db.agregar({ nombre: 'Ana', rol: 'CAJERO', pinHash: await argon2.hash('1111') }).id;
    // Turnos en distintos días (hora de La Paz = UTC−4)
    ctx.db.turno.agregar({ cajeroId: ctx.cajeroId, abiertoEn: new Date('2026-12-17T12:00:00Z'), efectivoInicialCentavos: 100, estado: 'CERRADO', diferenciaCentavos: -500, efectivoEsperadoCentavos: 1000, efectivoContadoCentavos: 500 });
    ctx.db.turno.agregar({ cajeroId: otroCajeroId, abiertoEn: new Date('2026-12-18T03:30:00Z'), efectivoInicialCentavos: 200, estado: 'CERRADO', diferenciaCentavos: 0 }); // 17/12 23:30 en La Paz
    ctx.db.turno.agregar({ cajeroId: otroCajeroId, abiertoEn: new Date('2026-12-18T04:00:00Z'), efectivoInicialCentavos: 300, estado: 'CERRADO', diferenciaCentavos: 250 }); // 18/12 00:00 en La Paz
    ctx.db.turno.agregar({ cajeroId: ctx.cajeroId, abiertoEn: new Date('2026-12-19T12:00:00Z'), efectivoInicialCentavos: 400 });
  });

  const ids = (body: { efectivoInicialCentavos: number }[]) => body.map((t) => t.efectivoInicialCentavos);

  it('sin filtros: todos los turnos con diferencia y nombre del cajero, más recientes primero', async () => {
    const r = await admin().get('/api/turnos').expect(200);
    expect(ids(r.body)).toEqual([400, 300, 200, 100]);
    expect(r.body[3]).toMatchObject({ cajeroNombre: 'Cajero 1', diferenciaCentavos: -500, estado: 'CERRADO' });
    expect(r.body[0]).toMatchObject({ estado: 'ABIERTO', diferenciaCentavos: null });
  });

  it('filtra por día en hora de La Paz (desde/hasta inclusive)', async () => {
    expect(ids((await admin().get('/api/turnos?desde=2026-12-17&hasta=2026-12-17')).body)).toEqual([200, 100]);
    expect(ids((await admin().get('/api/turnos?desde=2026-12-18')).body)).toEqual([400, 300]);
    expect(ids((await admin().get('/api/turnos?hasta=2026-12-18')).body)).toEqual([300, 200, 100]);
  });

  it('filtra por cajero', async () => {
    const r = await admin().get(`/api/turnos?cajeroId=${otroCajeroId}`).expect(200);
    expect(ids(r.body)).toEqual([300, 200]);
    expect(r.body.every((t: { cajeroNombre: string }) => t.cajeroNombre === 'Ana')).toBe(true);
  });

  it('filtros inválidos → 400 en español', async () => {
    expect((await admin().get('/api/turnos?desde=2026-12-20&hasta=2026-12-19').expect(400)).body.message).toBe(
      'La fecha "desde" no puede ser posterior a "hasta"',
    );
    expect((await admin().get('/api/turnos?desde=19-12-2026').expect(400)).body.message).toBe('La fecha debe tener el formato AAAA-MM-DD');
  });

  it('un cajero no puede ver la lista de turnos (403)', async () => {
    await cajero().get('/api/turnos').expect(403);
  });
});

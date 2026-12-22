import request from 'supertest';
import type { App } from 'supertest/types';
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

const cajero = {
  get: (ruta: string) => request(http).get(ruta).set('Authorization', `Bearer ${tokenCajero}`),
  post: (ruta: string, cuerpo: object) => request(http).post(ruta).set('Authorization', `Bearer ${tokenCajero}`).send(cuerpo),
};
const abrirCaja = () => cajero.post('/api/turnos/abrir', { efectivoInicialCentavos: 10000 }).expect(201);
const venta = (lineas: object[], extra: object = {}) => ({ lineas, clienteId: null, metodoPago: 'EFECTIVO', ...extra });

describe('GET /api/tipos-pan', () => {
  it('cajero y admin ven los tipos activos con precios', async () => {
    const r = await cajero.get('/api/tipos-pan').expect(200);
    expect(r.body).toEqual([
      { id: ctx.normalId, nombre: 'Pan normal', precioCentavos: 80, vendajePorcentaje: 15, umbralVendajeCentavos: 1000, panesPorLata: 20 },
      { id: ctx.hamburguesaId, nombre: 'Pan hamburguesa', precioCentavos: 90, vendajePorcentaje: 0, umbralVendajeCentavos: 0, panesPorLata: 18 },
    ]);
    await request(http).get('/api/tipos-pan').set('Authorization', `Bearer ${tokenAdmin}`).expect(200);
  });

  it('no muestra tipos inactivos', async () => {
    ctx.db.tipoPan.buscar(ctx.hamburguesaId).activo = false;
    expect((await cajero.get('/api/tipos-pan')).body).toHaveLength(1);
  });
});

describe('Los 10 casos de SPEC-001 guardados en BD', () => {
  const N = () => ctx.normalId;
  const H = () => ctx.hamburguesaId;
  const casos: [number, () => number, 'CANTIDAD' | 'BOLIVIANOS', number, number, number, number, number][] = [
    [1, N, 'CANTIDAD', 100, 100, 15, 115, 8000],
    [2, N, 'CANTIDAD', 10, 10, 0, 10, 800],
    [3, N, 'CANTIDAD', 13, 13, 1, 14, 1040],
    [4, N, 'BOLIVIANOS', 1000, 12, 1, 13, 1000],
    [5, N, 'BOLIVIANOS', 900, 11, 0, 11, 900],
    [6, H, 'CANTIDAD', 100, 100, 0, 100, 9000],
    [7, H, 'CANTIDAD', 150, 150, 0, 150, 13500],
    [8, H, 'BOLIVIANOS', 1000, 11, 0, 11, 1000],
  ];

  it.each(casos)('caso %i', async (_n, tipo, modo, valor, pagados, vendaje, entregados, cobro) => {
    await abrirCaja();
    const r = await cajero.post('/api/ventas', venta([{ tipoPanId: tipo(), modo, valor }])).expect(201);
    expect(r.body.totalCentavos).toBe(cobro);
    const guardada = ctx.db.lineaVenta.filas[0]!;
    expect(guardada).toMatchObject({
      ventaId: r.body.id,
      modo,
      valorIngresado: valor,
      panesPagados: pagados,
      panesVendaje: vendaje,
      panesEntregados: entregados,
      montoCentavos: cobro,
    });
    expect(ctx.db.venta.buscar(r.body.id).totalCentavos).toBe(cobro);
  });

  it('caso 9: Normal 0,50 Bs → 400 "Monto insuficiente para 1 pan" y no guarda nada', async () => {
    await abrirCaja();
    const r = await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.normalId, modo: 'BOLIVIANOS', valor: 50 }])).expect(400);
    expect(r.body).toEqual({ statusCode: 400, message: 'Monto insuficiente para 1 pan' });
    expect(ctx.db.venta.filas).toHaveLength(0);
  });

  it('caso 10: "Ambos" guarda 2 líneas y el total correcto (165 panes, Bs 125,00)', async () => {
    await abrirCaja();
    const r = await cajero
      .post(
        '/api/ventas',
        venta([
          { tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 100 },
          { tipoPanId: ctx.hamburguesaId, modo: 'CANTIDAD', valor: 50 },
        ]),
      )
      .expect(201);
    expect(r.body.totalCentavos).toBe(12500);
    expect(r.body.totalPanesEntregados).toBe(165);
    expect(r.body.lineas.map((l: { tipoPanNombre: string; panesEntregados: number }) => [l.tipoPanNombre, l.panesEntregados])).toEqual([
      ['Pan normal', 115],
      ['Pan hamburguesa', 50],
    ]);
    expect(ctx.db.lineaVenta.filas.filter((l) => l.ventaId === r.body.id)).toHaveLength(2);
    expect(ctx.db.venta.buscar(r.body.id).totalCentavos).toBe(12500);
  });
});

describe('Datos de la venta', () => {
  it('guarda turno, cajero, fecha de negocio (La Paz), snapshots y estado', async () => {
    const turno = (await abrirCaja()).body;
    ctx.reloj.fijar('2026-12-20T02:30:00Z'); // 19/12 22:30 en La Paz
    const r = await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 100 }], { metodoPago: 'QR' })).expect(201);
    expect(r.body).toMatchObject({
      turnoId: turno.id,
      cajeroId: ctx.cajeroId,
      clienteId: null,
      fechaNegocio: '2026-12-19',
      metodoPago: 'QR',
      estadoPago: 'REGISTRADO_MANUAL',
      estado: 'VALIDA',
    });
    expect(ctx.db.lineaVenta.filas[0]).toMatchObject({ precioCentavosSnapshot: 80, vendajePorcentajeSnapshot: 15, umbralVendajeSnapshot: 1000 });
  });

  it('ignora montos enviados por el cliente: el backend recalcula', async () => {
    await abrirCaja();
    const r = await cajero
      .post('/api/ventas', {
        lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 100, montoCentavos: 1, panesEntregados: 999 }],
        totalCentavos: 1,
        metodoPago: 'EFECTIVO',
      })
      .expect(201);
    expect(r.body.totalCentavos).toBe(8000);
    expect(ctx.db.venta.buscar(r.body.id).totalCentavos).toBe(8000);
    expect(ctx.db.lineaVenta.filas[0]!.panesEntregados).toBe(115);
  });

  it('cambiar el precio (admin) no altera ventas ya guardadas', async () => {
    await abrirCaja();
    const antes = (await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 100 }])).expect(201)).body;
    // Cambio de precio y vendaje (el endpoint del admin es de SPEC-007; aquí se cambia en la BD)
    Object.assign(ctx.db.tipoPan.buscar(ctx.normalId), { precioCentavos: 100, vendajePorcentaje: 10 });
    const despues = (await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 100 }])).expect(201)).body;

    expect(despues.totalCentavos).toBe(10000);
    expect(despues.lineas[0]).toMatchObject({ panesVendaje: 10, precioCentavosSnapshot: 100 });
    // La venta anterior sigue igual en BD y en la API
    expect(ctx.db.venta.buscar(antes.id).totalCentavos).toBe(8000);
    expect(ctx.db.lineaVenta.filas.find((l) => l.ventaId === antes.id)).toMatchObject({
      precioCentavosSnapshot: 80,
      vendajePorcentajeSnapshot: 15,
      panesVendaje: 15,
      montoCentavos: 8000,
    });
    const delTurno = (await cajero.get('/api/ventas/turno-actual').expect(200)).body;
    expect(delTurno.find((v: { id: number }) => v.id === antes.id).totalCentavos).toBe(8000);
  });
});

describe('Errores', () => {
  it('sin caja abierta → 409 "Abre la caja antes de vender"', async () => {
    const r = await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 100 }])).expect(409);
    expect(r.body).toEqual({ statusCode: 409, message: 'Abre la caja antes de vender' });
    expect(ctx.db.venta.filas).toHaveLength(0);
  });

  it('después de cerrar la caja tampoco se puede vender', async () => {
    await abrirCaja();
    await cajero.post('/api/turnos/cerrar', { efectivoContadoCentavos: 10000 }).expect(200);
    await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 1 }])).expect(409);
  });

  it('la venta usa el candado del cajero (no queda fuera del arqueo)', async () => {
    await abrirCaja();
    const antes = ctx.db.candadosPedidos;
    await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 1 }])).expect(201);
    expect(ctx.db.candadosPedidos).toBe(antes + 1);
  });

  it.each([
    [[{ modo: 'CANTIDAD', valor: 0 }], 'Ingresa una cantidad válida'],
    [[{ modo: 'CANTIDAD', valor: 2.5 }], 'Ingresa una cantidad válida'],
    [[{ modo: 'BOLIVIANOS', valor: -100 }], 'Ingresa una cantidad válida'],
  ])('cantidad inválida %j → 400', async (lineas, mensaje) => {
    await abrirCaja();
    const r = await cajero.post('/api/ventas', venta(lineas.map((l) => ({ ...l, tipoPanId: ctx.normalId })))).expect(400);
    expect(r.body.message).toBe(mensaje);
  });

  it('cliente inexistente → 404 "Cliente no encontrado"', async () => {
    await abrirCaja();
    const r = await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 }], { clienteId: 99 })).expect(404);
    expect(r.body.message).toBe('Cliente no encontrado');
  });

  it('cliente existente se guarda en la venta', async () => {
    await abrirCaja();
    const cliente = ctx.db.cliente.agregar({ nombre: 'Doña Rosa', creadoPorId: ctx.cajeroId });
    const r = await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 }], { clienteId: cliente.id })).expect(201);
    expect(ctx.db.venta.buscar(r.body.id).clienteId).toBe(cliente.id);
  });

  it('el mismo tipo dos veces → 400', async () => {
    await abrirCaja();
    const l = { tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 };
    expect((await cajero.post('/api/ventas', venta([l, l])).expect(400)).body.message).toBe('Cada tipo de pan puede ir una sola vez');
  });

  it('tipo inexistente o inactivo → 400 "Tipo de pan no disponible"', async () => {
    await abrirCaja();
    expect((await cajero.post('/api/ventas', venta([{ tipoPanId: 99, modo: 'CANTIDAD', valor: 10 }])).expect(400)).body.message).toBe(
      'Tipo de pan no disponible',
    );
    ctx.db.tipoPan.buscar(ctx.hamburguesaId).activo = false;
    await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.hamburguesaId, modo: 'CANTIDAD', valor: 10 }])).expect(400);
  });

  it('el admin no puede vender (403)', async () => {
    await request(http)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send(venta([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 }]))
      .expect(403);
  });
});

describe('Previsualizar y ventas del turno', () => {
  it('previsualizar calcula sin guardar (y no exige caja abierta)', async () => {
    const r = await cajero
      .post('/api/ventas/previsualizar', venta([{ tipoPanId: ctx.normalId, modo: 'BOLIVIANOS', valor: 1000 }]))
      .expect(200);
    expect(r.body).toMatchObject({ totalCentavos: 1000, totalPanesEntregados: 13 });
    expect(r.body.lineas[0]).toMatchObject({ panesPagados: 12, panesVendaje: 1, tipoPanNombre: 'Pan normal' });
    expect(ctx.db.venta.filas).toHaveLength(0);
  });

  it('GET /api/ventas/turno-actual lista solo las ventas del turno abierto', async () => {
    await abrirCaja();
    await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 }])).expect(201);
    ctx.reloj.avanzarMinutos(1);
    await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.hamburguesaId, modo: 'CANTIDAD', valor: 5 }])).expect(201);
    ctx.db.venta.agregar({ turnoId: 999, cajeroId: ctx.cajeroId, totalCentavos: 1, metodoPago: 'EFECTIVO' });
    const r = await cajero.get('/api/ventas/turno-actual').expect(200);
    expect(r.body.map((v: { totalCentavos: number }) => v.totalCentavos)).toEqual([450, 800]);
  });

  it('el arqueo del turno incluye las ventas registradas (efectivo y QR)', async () => {
    await abrirCaja();
    await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 100 }])).expect(201);
    await cajero.post('/api/ventas', venta([{ tipoPanId: ctx.hamburguesaId, modo: 'CANTIDAD', valor: 50 }], { metodoPago: 'QR' })).expect(201);
    const r = await cajero.get('/api/turnos/actual/resumen').expect(200);
    expect(r.body).toMatchObject({ ventas: 2, totalEfectivoCentavos: 8000, totalQrCentavos: 4500, efectivoEsperadoCentavos: 18000 });
  });
});

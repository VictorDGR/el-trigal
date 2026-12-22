import request from 'supertest';
import type { App } from 'supertest/types';
import { armarVentaLocal, generarUuid, type CatalogoSyncApi, type ListaSyncAdminApi, type ResultadoSyncCarro, type ResultadoSyncVenta, type VentaSync } from '@el-trigal/shared';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';

/** SPEC-015: caja local-first. Reloj falso: sábado 19/12/2026 08:00 en La Paz (12:00 UTC). */

let ctx: Contexto;
let http: App;
let admin: string;
let cajero: string;
let turnoId: number;

beforeEach(async () => {
  ctx = await crearAppDePrueba();
  http = ctx.app.getHttpServer() as App;
  admin = (await request(http).post('/api/auth/admin').send({ usuario: 'admin', password: ADMIN_PASSWORD }).expect(200)).body.token as string;
  cajero = (await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO }).expect(200)).body.token as string;
  turnoId = (await como(cajero).post('/api/turnos/abrir', { efectivoInicialCentavos: 10000 }).expect(201)).body.id as number;
});
afterEach(async () => ctx.app.close());

const como = (t: string) => ({
  get: (u: string) => request(http).get(u).set('Authorization', `Bearer ${t}`),
  post: (u: string, c: object = {}) => request(http).post(u).set('Authorization', `Bearer ${t}`).send(c),
  patch: (u: string, c: object = {}) => request(http).patch(u).set('Authorization', `Bearer ${t}`).send(c),
});

const tipos = () => ctx.db.tipoPan.filas.map((t) => ({ id: t.id, precioCentavos: t.precioCentavos as number, vendajePorcentaje: t.vendajePorcentaje as number, umbralVendajeCentavos: t.umbralVendajeCentavos as number }));
const enMinutos = (min: number) => new Date(ctx.reloj.ahora().getTime() + min * 60_000).toISOString();

function ventaLocal(valor = 100, extra: Partial<Parameters<typeof armarVentaLocal>[0]> = {}): VentaSync {
  return armarVentaLocal({
    uuid: generarUuid(),
    turnoId,
    tipos: tipos(),
    lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor }],
    clienteId: null,
    metodoPago: 'EFECTIVO',
    creadaEnDispositivo: enMinutos(1),
    desfaseMs: 0,
    sinConexion: true,
    ...extra,
  });
}
const sincronizar = (ventas: VentaSync[], token = cajero, cajeroId = ctx.cajeroId) => como(token).post('/api/sync/ventas', { cajeroId, dispositivo: 'Prueba', ventas });
const carroLocal = (minuto: number, extra: object = {}) => ({ uuid: generarUuid(), tipoPanId: ctx.normalId, latasCompletas: 5, panesPorLata: 20, panesUltimaLata: 0, creadoEnDispositivo: enMinutos(minuto), desfaseMs: 0, ...extra });

describe('Catálogo y salud', () => {
  it('el catálogo trae tipos con precio, clientes, stock, día y hora del servidor', async () => {
    await como(cajero).post('/api/clientes', { nombre: 'Rosa Mamani', celular: '71234567' }).expect(201);
    const c = (await como(cajero).get('/api/sync/catalogo').expect(200)).body as CatalogoSyncApi;
    expect(c.fecha).toBe('2026-12-19');
    expect(c.diaCerrado).toBe(false);
    expect(c.horaServidor).toBe('2026-12-19T12:00:00.000Z');
    expect(c.tipos.map((t) => t.precioCentavos)).toEqual([80, 90]);
    expect(c.clientes).toEqual([{ id: expect.any(Number), nombre: 'Rosa Mamani', celular: '71234567' }]);
    expect(c.stock.tipos).toHaveLength(2);
  });
});

describe('Ventas: idempotencia (E8)', () => {
  it('guarda con los datos del dispositivo y el mismo lote dos veces no duplica', async () => {
    const v = ventaLocal(100);
    const r1 = (await sincronizar([v]).expect(200)).body as ResultadoSyncVenta[];
    expect(r1[0]).toMatchObject({ uuid: v.uuid, estado: 'GUARDADA', venta: { totalCentavos: 8000, totalPanesEntregados: 115 } });
    const r2 = (await sincronizar([v]).expect(200)).body as ResultadoSyncVenta[];
    expect(r2[0]).toMatchObject({ uuid: v.uuid, estado: 'YA_EXISTIA', venta: { id: r1[0]!.venta!.id } });
    expect(ctx.db.venta.filas).toHaveLength(1);
    const fila = ctx.db.venta.filas[0]!;
    expect(fila).toMatchObject({ uuid: v.uuid, origen: 'OFFLINE', relojDudoso: false, diferenciaPrecio: false, sincronizadaTrasCierre: false });
    expect(ctx.db.candadosPedidos).toBeGreaterThan(0); // mismo candado por cajero que la venta en línea
  });

  it('un corte a mitad de la sincronización: al reenviar, lo ya guardado no se duplica', async () => {
    const lote = [ventaLocal(1), ventaLocal(2), ventaLocal(3)];
    await sincronizar(lote).expect(200);
    const r = (await sincronizar([...lote, ventaLocal(4), ventaLocal(5)]).expect(200)).body as ResultadoSyncVenta[];
    expect(r.map((x) => x.estado)).toEqual(['YA_EXISTIA', 'YA_EXISTIA', 'YA_EXISTIA', 'GUARDADA', 'GUARDADA']);
    expect(ctx.db.venta.filas).toHaveLength(5);
  });

  it('las ventas sincronizadas cuentan en el turno y en "Mis ventas"', async () => {
    await sincronizar([ventaLocal(10), ventaLocal(20)]).expect(200);
    const mias = (await como(cajero).get('/api/ventas/turno-actual').expect(200)).body as unknown[];
    expect(mias).toHaveLength(2);
  });

  it('POST /api/ventas con uuid (Entregar reserva) también es idempotente', async () => {
    const uuid = generarUuid();
    const cuerpo = { lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 5 }], clienteId: null, metodoPago: 'EFECTIVO', uuid };
    const a = (await como(cajero).post('/api/ventas', cuerpo).expect(201)).body as { id: number };
    const b = (await como(cajero).post('/api/ventas', cuerpo).expect(201)).body as { id: number };
    expect(b.id).toBe(a.id);
    expect(ctx.db.venta.filas).toHaveLength(1);
  });
});

describe('Precio (L8)', () => {
  it('el admin cambió el precio sin conexión: se guarda con el precio local y queda la diferencia en Bs', async () => {
    const v = ventaLocal(100); // a Bs 0,80
    await como(admin).patch(`/api/tipos-pan/${ctx.normalId}`, { precioCentavos: 100 }).expect(200);
    expect(ctx.db.historialPrecio.filas.filter((h) => h.tipoPanId === ctx.normalId)).toHaveLength(2);
    const r = (await sincronizar([v]).expect(200)).body as ResultadoSyncVenta[];
    expect(r[0]!.estado).toBe('GUARDADA');
    expect(ctx.db.venta.filas[0]).toMatchObject({ totalCentavos: 8000, diferenciaPrecio: true, diferenciaPrecioCentavos: 2000 });
    const lista = (await como(admin).get('/api/admin/sync/rechazos').expect(200)).body as ListaSyncAdminApi;
    expect(lista.marcadas[0]).toMatchObject({ diferenciaPrecio: true, diferenciaPrecioCentavos: 2000 });
  });

  it('un precio que nunca existió se rechaza, queda en Admin → Sincronización y no se duplica el rechazo', async () => {
    const v = armarVentaLocal({ uuid: generarUuid(), turnoId, tipos: [{ id: ctx.normalId, precioCentavos: 55, vendajePorcentaje: 15, umbralVendajeCentavos: 1000 }], lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 }], clienteId: null, metodoPago: 'EFECTIVO', creadaEnDispositivo: enMinutos(1), desfaseMs: 0, sinConexion: true });
    const r = (await sincronizar([v]).expect(200)).body as ResultadoSyncVenta[];
    expect(r[0]).toEqual({ uuid: v.uuid, estado: 'RECHAZADA', motivo: 'Precio no válido' });
    await sincronizar([v]).expect(200);
    expect(ctx.db.sincronizacionRechazo.filas).toHaveLength(1);
    expect(ctx.db.venta.filas).toHaveLength(0);
    const lista = (await como(admin).get('/api/admin/sync/rechazos').expect(200)).body as ListaSyncAdminApi;
    expect(lista.pendientes).toBe(1);
    expect(lista.rechazos[0]).toMatchObject({ tipo: 'VENTA', motivo: 'Precio no válido', cajeroNombre: 'Cajero 1', resumen: { totalCentavos: 550, metodoPago: 'EFECTIVO' } });
  });

  it('montos alterados → rechazada', async () => {
    const v = ventaLocal(10);
    const r = (await sincronizar([{ ...v, lineas: [{ ...v.lineas[0]!, montoCentavos: 1 }], totalCentavos: 1 }]).expect(200)).body as ResultadoSyncVenta[];
    expect(r[0]!.motivo).toBe('Los montos no coinciden con el cálculo');
  });
});

describe('Turno cerrado (L4) y registro por el admin', () => {
  it('rechaza la venta si el turno ya se cerró; el admin la registra en un turno de ajuste con nota', async () => {
    const v = ventaLocal(10);
    await como(cajero).post('/api/turnos/cerrar', { efectivoContadoCentavos: 10000 }).expect(200);
    const r = (await sincronizar([v]).expect(200)).body as ResultadoSyncVenta[];
    expect(r[0]).toMatchObject({ estado: 'RECHAZADA', motivo: 'El turno ya estaba cerrado' });
    const rechazo = ctx.db.sincronizacionRechazo.filas[0]!;

    // Sin turno abierto, "en su turno abierto" no se puede
    await como(admin).post(`/api/admin/sync/rechazos/${rechazo.id}/registrar`, { destino: 'TURNO_ABIERTO', nota: 'Cobrada sin conexión' }).expect(409);
    const ok = (await como(admin).post(`/api/admin/sync/rechazos/${rechazo.id}/registrar`, { destino: 'AJUSTE', nota: 'Cobrada sin conexión' }).expect(200)).body as { ventaId: number };
    const venta = ctx.db.venta.buscar(ok.ventaId);
    const ajuste = ctx.db.turno.buscar(venta.turnoId);
    expect(ajuste).toMatchObject({ esAjuste: true, estado: 'CERRADO', diferenciaCentavos: 0, efectivoContadoCentavos: 800 });
    expect(ctx.db.sincronizacionRechazo.filas[0]).toMatchObject({ resuelto: true, ventaId: ok.ventaId, notaResolucion: 'Cobrada sin conexión' });
    // Ni TURNO_CERRADO ni DESCUADRE para el turno de ajuste
    expect(ctx.db.envioExterno.filas.filter((e) => e.tipo === 'TURNO_CERRADO')).toHaveLength(1);
    // Si la caja la reenvía, ya existe
    const r2 = (await sincronizar([v]).expect(200)).body as ResultadoSyncVenta[];
    expect(r2[0]!.estado).toBe('YA_EXISTIA');
    // Resuelto no se resuelve dos veces
    await como(admin).post(`/api/admin/sync/rechazos/${rechazo.id}/resolver`, { nota: 'otra vez' }).expect(409);
  });

  it('o en el turno abierto del mismo cajero', async () => {
    const v = ventaLocal(10);
    await como(cajero).post('/api/turnos/cerrar', { efectivoContadoCentavos: 10000 }).expect(200);
    await sincronizar([v]).expect(200);
    const nuevo = (await como(cajero).post('/api/turnos/abrir', { efectivoInicialCentavos: 0 }).expect(201)).body as { id: number };
    const rechazo = ctx.db.sincronizacionRechazo.filas[0]!;
    const lista = (await como(admin).get('/api/admin/sync/rechazos').expect(200)).body as ListaSyncAdminApi;
    expect(lista.rechazos[0]!.turnoAbiertoId).toBe(nuevo.id);
    const ok = (await como(admin).post(`/api/admin/sync/rechazos/${rechazo.id}/registrar`, { destino: 'TURNO_ABIERTO', nota: 'Registrada en su turno' }).expect(200)).body as { ventaId: number };
    expect(ctx.db.venta.buscar(ok.ventaId).turnoId).toBe(nuevo.id);
  });

  it('resolver con nota (sin registrar)', async () => {
    await como(cajero).post('/api/turnos/cerrar', { efectivoContadoCentavos: 10000 }).expect(200);
    await sincronizar([ventaLocal(10)]).expect(200);
    const id = ctx.db.sincronizacionRechazo.filas[0]!.id;
    await como(admin).post(`/api/admin/sync/rechazos/${id}/resolver`, { nota: '' }).expect(400);
    await como(admin).post(`/api/admin/sync/rechazos/${id}/resolver`, { nota: 'Era una prueba' }).expect(200);
    expect(ctx.db.sincronizacionRechazo.filas[0]).toMatchObject({ resuelto: true, notaResolucion: 'Era una prueba' });
  });
});

describe('Permisos y límites', () => {
  it('otro cajero no puede sincronizar ventas ajenas; un admin sí (cajero desactivado)', async () => {
    const otro = ctx.db.agregar({ nombre: 'Cajero 2', rol: 'CAJERO', pinHash: ctx.db.buscar(ctx.cajeroId).pinHash });
    const tOtro = (await request(http).post('/api/auth/pin').send({ cajeroId: otro.id, pin: PIN_CAJERO }).expect(200)).body.token as string;
    const r = await sincronizar([ventaLocal(5)], tOtro).expect(403);
    expect(r.body.message).toBe('Solo el mismo cajero o un admin puede sincronizar estas ventas');
    ctx.db.buscar(ctx.cajeroId).activo = false;
    const ok = (await sincronizar([ventaLocal(5)], admin).expect(200)).body as ResultadoSyncVenta[];
    expect(ok[0]!.estado).toBe('GUARDADA');
    expect(ctx.db.venta.filas[0]!.cajeroId).toBe(ctx.cajeroId);
  });

  it('lote de más de 50 → 400', async () => {
    const lote = Array.from({ length: 51 }, () => ventaLocal(1));
    const r = await sincronizar(lote).expect(400);
    expect(JSON.stringify(r.body)).toContain('Lote demasiado grande (máx. 50)');
  });
});

describe('Reloj (L2/L3)', () => {
  it('sin medición del desfase → hora del dispositivo y reloj dudoso', async () => {
    await sincronizar([ventaLocal(5, { desfaseMs: null })]).expect(200);
    expect(ctx.db.venta.filas[0]!.relojDudoso).toBe(true);
  });

  it('corrige la hora con el desfase guardado; una venta de las 23:50 sincronizada al día siguiente cuenta en su día', async () => {
    // El dispositivo atrasa 2 min: su "23:48" son las 23:50 reales (03:50 UTC del 20)
    ctx.reloj.fijar('2026-12-20T03:55:00Z');
    const v = ventaLocal(5, { creadaEnDispositivo: '2026-12-20T03:48:00.000Z', desfaseMs: 120_000 });
    ctx.reloj.fijar('2026-12-20T04:10:00Z'); // 00:10 del 20 en La Paz
    await sincronizar([v]).expect(200);
    const fila = ctx.db.venta.filas[0]!;
    expect(fila.creadaEn.toISOString()).toBe('2026-12-20T03:50:00.000Z');
    expect(fila.fechaNegocio.toISOString().slice(0, 10)).toBe('2026-12-19');
    expect(fila.relojDudoso).toBe(false);
  });

  it('una hora antes de abrir el turno no se rechaza: se ajusta y queda dudosa', async () => {
    await sincronizar([ventaLocal(5, { creadaEnDispositivo: enMinutos(-90) })]).expect(200);
    expect(ctx.db.venta.filas[0]).toMatchObject({ relojDudoso: true });
  });
});

describe('Día cerrado (SPEC-014)', () => {
  it('ventas y carros que llegan después del cierre se aceptan, se marcan y generan VENTAS_TRAS_CIERRE', async () => {
    const v = ventaLocal(100);
    const c = carroLocal(2);
    await como(admin).post('/api/admin/cierre-dia', { fecha: '2026-12-19', forzar: true }).expect(200);
    const r = (await sincronizar([v]).expect(200)).body as ResultadoSyncVenta[];
    expect(r[0]!.estado).toBe('GUARDADA');
    expect(ctx.db.venta.filas[0]!.sincronizadaTrasCierre).toBe(true);
    await como(cajero).post('/api/sync/carros', { cajeroId: ctx.cajeroId, carros: [c] }).expect(200);
    expect(ctx.db.carro.filas[0]!.sincronizadoTrasCierre).toBe(true);
    const auditorias = ctx.db.envioExterno.filas.filter((e) => e.subtipo === 'VENTAS_TRAS_CIERRE');
    expect(auditorias).toHaveLength(2);
    expect((auditorias[0]!.payload as { detalle: object }).detalle).toEqual({ fecha: '19/12/2026', ventas: 1, carros: 0, montoBs: 'Bs 80,00' });
    expect((auditorias[1]!.payload as { detalle: object }).detalle).toMatchObject({ ventas: 0, carros: 1 });
  });
});

describe('Carros sin conexión', () => {
  it('el número se asigna al sincronizar, en el orden en que se crearon en el dispositivo', async () => {
    await como(cajero).post('/api/carros', { fecha: '2026-12-19', tipoPanId: ctx.normalId, latasCompletas: 1, panesPorLata: 20, panesUltimaLata: 0 }).expect(201);
    const tarde = carroLocal(-10);
    const temprano = carroLocal(-30, { tipoPanId: ctx.hamburguesaId, panesPorLata: 18 });
    const r = (await como(cajero).post('/api/sync/carros', { cajeroId: ctx.cajeroId, carros: [tarde, temprano] }).expect(200)).body as ResultadoSyncCarro[];
    expect(r.map((x) => [x.uuid, x.estado, x.carro?.numeroDelDia])).toEqual([
      [tarde.uuid, 'GUARDADA', 3],
      [temprano.uuid, 'GUARDADA', 2],
    ]);
    const r2 = (await como(cajero).post('/api/sync/carros', { cajeroId: ctx.cajeroId, carros: [tarde, temprano] }).expect(200)).body as ResultadoSyncCarro[];
    expect(r2.map((x) => [x.estado, x.carro?.numeroDelDia])).toEqual([
      ['YA_EXISTIA', 3],
      ['YA_EXISTIA', 2],
    ]);
    expect(ctx.db.carro.filas).toHaveLength(3);
  });
});

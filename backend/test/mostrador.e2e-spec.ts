import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';

/** SPEC-012: reservas en el mostrador. Reloj falso: sábado 19/12/2026 08:00 en La Paz. */

let ctx: Contexto;
let http: App;
let cajero: string;
let admin: string;
const HOY = '2026-12-19';

beforeEach(async () => {
  ctx = await crearAppDePrueba();
  http = ctx.app.getHttpServer() as App;
  cajero = (await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO }).expect(200)).body.token as string;
  admin = (await request(http).post('/api/auth/admin').send({ usuario: 'admin', password: ADMIN_PASSWORD }).expect(200)).body.token as string;
});
afterEach(async () => ctx.app.close());

const como = (token: string) => ({
  get: (url: string) => request(http).get(url).set('Authorization', `Bearer ${token}`),
  post: (url: string, cuerpo: object = {}) => request(http).post(url).set('Authorization', `Bearer ${token}`).send(cuerpo),
});

async function cliente(nombre = 'Rosa') {
  const u = ctx.db.usuario.agregar({ nombre, rol: 'CLIENTE', googleSub: `sub-${nombre}` });
  const c = ctx.db.cliente.agregar({ nombre, celular: '71234567', creadoPorId: u.id });
  ctx.db.perfilCliente.agregar({ usuarioId: u.id, nombre, celular: '71234567', nombreTienda: 'Tienda', clienteId: c.id });
  const token = await ctx.app.get(JwtService).signAsync({ sub: u.id, rol: 'CLIENTE', via: 'google' }, { expiresIn: 3600 });
  return { token, clienteId: c.id };
}

const carro = (tipoPanId: number, totalPanes: number) =>
  ctx.db.carro.agregar({ fechaNegocio: new Date(`${HOY}T00:00:00.000Z`), numeroDelDia: ctx.db.carro.filas.length + 1, tipoPanId, latasCompletas: 1, panesPorLata: totalPanes, totalPanes, registradoPorId: ctx.adminId });

async function reservar(token: string, cantidad: number, hora = '09:00', fecha = HOY) {
  return (await como(token).post('/api/portal/reservas', { fecha, hora, lineas: [{ tipoPanId: ctx.normalId, cantidad }] }).expect(201)).body as { id: number };
}

const historial = (id: number) => ctx.db.historialReserva.filas.filter((h) => h.reservaId === id).map((h) => `${h.estadoAnterior ?? '∅'}→${h.estadoNuevo}`);

describe('Resumen para las notificaciones', () => {
  it('cuenta las pendientes de hoy, la última y la más antigua; las de mañana no suenan (R5)', async () => {
    carro(ctx.normalId, 300);
    const rosa = await cliente('Rosa');
    await reservar(rosa.token, 20);
    ctx.reloj.avanzarMinutos(3);
    const ana = await cliente('Ana');
    const ultima = await reservar(ana.token, 30, '10:00');
    await reservar(ana.token, 10, '07:00', '2026-12-20');
    const r = await como(cajero).get('/api/caja/reservas/resumen').expect(200);
    expect(r.body).toMatchObject({ pendientes: 2, recordatorioMin: 5, faltantes: [] });
    expect(r.body.ultima).toMatchObject({ id: ultima.id, cliente: 'Ana', resumen: '30 normal', hora: '10:00' });
    expect(r.body.pendienteMasAntigua).toBe('2026-12-19T12:00:00.000Z');
    const lista = await como(cajero).get('/api/caja/reservas?vista=pendientes').expect(200);
    expect(lista.body.reservas.map((x: { cliente: { nombre: string } }) => x.cliente.nombre)).toEqual(['Rosa', 'Ana']);
    expect(lista.body.manana).toBe(1);
    expect(lista.body.reservas[0].cliente.celular).toBe('71234567');
  });

  it('el cliente no puede usar la caja', async () => {
    const rosa = await cliente();
    await como(rosa.token).get('/api/caja/reservas/resumen').expect(403);
  });
});

describe('Confirmar', () => {
  it('"Listo ahora" valida el stock; "Listo a las HH:MM" no (R4) y no puede pasar el límite', async () => {
    carro(ctx.normalId, 60);
    const rosa = await cliente();
    const { id } = await reservar(rosa.token, 40); // 46 con yapa
    ctx.db.carro.filas[0]!.totalPanes = 30; // corrigieron el carro: ya no alcanza
    const r = await como(cajero).post(`/api/caja/reservas/${id}/confirmar`, {}).expect(409);
    expect(r.body.message).toBe('No alcanza el pan: disponible 30 normal');
    expect((await como(cajero).post(`/api/caja/reservas/${id}/confirmar`, { listoA: '09:45' }).expect(400)).body.message).toBe('La hora de listo no puede ser después de la hora límite de retiro');
    const ok = await como(cajero).post(`/api/caja/reservas/${id}/confirmar`, { listoA: '08:45', nota: 'Sale en el carro de las 8:30' }).expect(200);
    expect(ok.body).toMatchObject({ estado: 'CONFIRMADA', listoA: '08:45', notaCajera: 'Sale en el carro de las 8:30' });
    expect(historial(id)).toEqual(['∅→PENDIENTE', 'PENDIENTE→CONFIRMADA']);
    // El cliente lo ve en su portal
    const mias = await como(rosa.token).get('/api/portal/reservas').expect(200);
    expect(mias.body[0]).toMatchObject({ estado: 'CONFIRMADA', listoA: '08:45' });
  });

  it('confirmar con cambios: solo bajar; recalcula la yapa con /shared y el cliente ve lo pedido', async () => {
    carro(ctx.normalId, 200);
    const rosa = await cliente();
    const { id } = await reservar(rosa.token, 100);
    expect((await como(cajero).post(`/api/caja/reservas/${id}/confirmar`, { lineas: [{ tipoPanId: ctx.normalId, cantidad: 120 }] }).expect(400)).body.message).toBe('Solo puedes reducir cantidades al confirmar con cambios');
    const r = await como(cajero).post(`/api/caja/reservas/${id}/confirmar`, { lineas: [{ tipoPanId: ctx.normalId, cantidad: 80 }] }).expect(200);
    expect(r.body).toMatchObject({ estado: 'CONFIRMADA', confirmadaConCambios: true, montoEstimadoCentavos: 6400 });
    expect(r.body.lineas[0]).toMatchObject({ cantidad: 80, cantidadPedida: 100, panesEntregados: 92 });
  });

  it('dos cajeras: solo la primera; la segunda ve quién la atendió. Mañana no se confirma (R5)', async () => {
    carro(ctx.normalId, 200);
    const rosa = await cliente();
    const { id } = await reservar(rosa.token, 10);
    await como(cajero).post(`/api/caja/reservas/${id}/confirmar`, {}).expect(200);
    expect((await como(admin).post(`/api/caja/reservas/${id}/confirmar`, {}).expect(409)).body.message).toBe('Esta reserva ya fue atendida por Cajero 1');
    const futura = await reservar(rosa.token, 10, '07:00', '2026-12-20');
    expect((await como(cajero).post(`/api/caja/reservas/${futura.id}/confirmar`, {}).expect(409)).body.message).toBe('Solo se confirman las reservas de hoy');
  });

  it('rechazar exige motivo y el cliente lo ve', async () => {
    carro(ctx.normalId, 200);
    const rosa = await cliente();
    const { id } = await reservar(rosa.token, 10);
    expect((await como(cajero).post(`/api/caja/reservas/${id}/rechazar`, { motivo: '' }).expect(400)).body.message).toBe('Escribe el motivo del rechazo');
    await como(cajero).post(`/api/caja/reservas/${id}/rechazar`, { motivo: 'No hay pan suficiente' }).expect(200);
    const h = await como(rosa.token).get('/api/portal/reservas?estado=historial').expect(200);
    expect(h.body[0]).toMatchObject({ estado: 'RECHAZADA', motivo: 'No hay pan suficiente' });
  });
});

describe('Entregar y cobrar', () => {
  it('la venta con reservaId deja la reserva ENTREGADA, con el cliente y el precio vigente', async () => {
    carro(ctx.normalId, 200);
    const rosa = await cliente();
    const { id } = await reservar(rosa.token, 100);
    await como(cajero).post(`/api/caja/reservas/${id}/confirmar`, {}).expect(200);
    ctx.db.tipoPan.buscar(ctx.normalId).precioCentavos = 90; // subió el precio después de reservar
    const venta = { lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 100 }], clienteId: null, metodoPago: 'EFECTIVO', reservaId: id };
    expect((await como(cajero).post('/api/ventas', venta).expect(409)).body.message).toBe('Abre la caja antes de vender');
    await como(cajero).post('/api/turnos/abrir', { efectivoInicialCentavos: 10000 }).expect(201);
    const v = (await como(cajero).post('/api/ventas', venta).expect(201)).body;
    expect(v).toMatchObject({ reservaId: id, clienteId: rosa.clienteId, totalCentavos: 9000 });
    expect(ctx.db.reserva.buscar(id)).toMatchObject({ estado: 'ENTREGADA', ventaId: v.id });
    expect(historial(id)).toEqual(['∅→PENDIENTE', 'PENDIENTE→CONFIRMADA', 'CONFIRMADA→ENTREGADA']);
    expect((await como(cajero).post('/api/ventas', venta).expect(409)).body.message).toBe('Esta reserva ya fue atendida por Cajero 1');
  });

  it('una pendiente no se entrega; una confirmada con el límite vencido sí (R6)', async () => {
    carro(ctx.normalId, 200);
    await como(cajero).post('/api/turnos/abrir', { efectivoInicialCentavos: 10000 }).expect(201);
    const rosa = await cliente();
    const { id } = await reservar(rosa.token, 10);
    const venta = { lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 }], clienteId: null, metodoPago: 'QR', reservaId: id };
    expect((await como(cajero).post('/api/ventas', venta).expect(409)).body.message).toBe('La reserva no está confirmada');
    await como(cajero).post(`/api/caja/reservas/${id}/confirmar`, {}).expect(200);
    ctx.reloj.fijar('2026-12-19T14:00:00Z'); // 10:00, límite 09:30
    await como(cajero).post('/api/ventas', venta).expect(201);
  });

  it('anular la venta: la reserva vuelve a CONFIRMADA (mismo día, antes del límite) y la venta conserva su reservaId (R2)', async () => {
    carro(ctx.normalId, 200);
    await como(cajero).post('/api/turnos/abrir', { efectivoInicialCentavos: 10000 }).expect(201);
    const rosa = await cliente();
    const { id } = await reservar(rosa.token, 10, '11:00');
    await como(cajero).post(`/api/caja/reservas/${id}/confirmar`, {}).expect(200);
    const v = (await como(cajero).post('/api/ventas', { lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 }], clienteId: null, metodoPago: 'EFECTIVO', reservaId: id }).expect(201)).body;
    await como(admin).post(`/api/ventas/${v.id}/anular`, { motivo: 'Cobro duplicado' }).expect(200);
    expect(ctx.db.reserva.buscar(id)).toMatchObject({ estado: 'CONFIRMADA', ventaId: null });
    expect(ctx.db.venta.buscar(v.id)).toMatchObject({ estado: 'ANULADA', reservaId: id });
    // Se puede volver a entregar con otra venta
    await como(cajero).post('/api/ventas', { lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 }], clienteId: null, metodoPago: 'EFECTIVO', reservaId: id }).expect(201);
  });

  it('anular después del límite: la reserva queda CANCELADA "Venta anulada"', async () => {
    carro(ctx.normalId, 200);
    await como(cajero).post('/api/turnos/abrir', { efectivoInicialCentavos: 10000 }).expect(201);
    const rosa = await cliente();
    const { id } = await reservar(rosa.token, 10);
    await como(cajero).post(`/api/caja/reservas/${id}/confirmar`, {}).expect(200);
    const v = (await como(cajero).post('/api/ventas', { lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 10 }], clienteId: null, metodoPago: 'EFECTIVO', reservaId: id }).expect(201)).body;
    ctx.reloj.fijar('2026-12-19T14:00:00Z');
    await como(admin).post(`/api/ventas/${v.id}/anular`, { motivo: 'Error de cobro' }).expect(200);
    expect(ctx.db.reserva.buscar(id)).toMatchObject({ estado: 'CANCELADA', motivo: 'Venta anulada', ventaId: null });
  });
});

describe('No vino y aviso de E9', () => {
  it('"No vino" solo después del límite; libera el pan', async () => {
    carro(ctx.normalId, 200);
    const rosa = await cliente();
    const { id } = await reservar(rosa.token, 10);
    await como(cajero).post(`/api/caja/reservas/${id}/confirmar`, {}).expect(200);
    expect((await como(cajero).post(`/api/caja/reservas/${id}/no-vino`).expect(409)).body.message).toBe("Solo puedes marcar 'No vino' después de la hora límite");
    ctx.reloj.fijar('2026-12-19T14:00:00Z');
    const r = await como(cajero).post(`/api/caja/reservas/${id}/no-vino`).expect(200);
    expect(r.body).toMatchObject({ estado: 'VENCIDA', motivo: 'No vino' });
  });

  it('si las ventas dejan menos pan que lo confirmado, el resumen trae el faltante (sin bloquear la venta)', async () => {
    carro(ctx.normalId, 150);
    await como(cajero).post('/api/turnos/abrir', { efectivoInicialCentavos: 10000 }).expect(201);
    const rosa = await cliente();
    const { id } = await reservar(rosa.token, 100, '11:00'); // 115
    await como(cajero).post(`/api/caja/reservas/${id}/confirmar`, {}).expect(200);
    await como(cajero).post('/api/ventas', { lineas: [{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 50 }], clienteId: null, metodoPago: 'EFECTIVO' }).expect(201); // 57 con yapa → quedan 93
    const r = await como(cajero).get('/api/caja/reservas/resumen').expect(200);
    expect(r.body.faltantes).toEqual([{ tipoPanId: ctx.normalId, nombre: 'Pan normal', faltan: 22 }]);
  });
});

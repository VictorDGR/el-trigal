import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ReservasService } from '../src/reservas/reservas.service';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';

/** SPEC-011: reservas. Reloj falso: sábado 19/12/2026 08:00 en La Paz (12:00 UTC). */

let ctx: Contexto;
let http: App;
const HOY = '2026-12-19';
const MANANA = '2026-12-20'; // domingo: 06:00–12:00

beforeEach(async () => {
  ctx = await crearAppDePrueba();
  http = ctx.app.getHttpServer() as App;
});
afterEach(async () => {
  await ctx.app.close();
  delete process.env.TAREAS_SECRET;
});

/** Cliente del portal (vinculado o no) y su token. */
async function cliente(nombre = 'Rosa', vinculado = true) {
  const u = ctx.db.usuario.agregar({ nombre, rol: 'CLIENTE', googleSub: `sub-${nombre}`, correo: `${nombre.toLowerCase()}@gmail.com` });
  const c = vinculado ? ctx.db.cliente.agregar({ nombre, celular: null, creadoPorId: u.id }) : null;
  ctx.db.perfilCliente.agregar({ usuarioId: u.id, nombre, celular: '71234567', nombreTienda: 'Tienda', clienteId: c?.id ?? null });
  const token = await ctx.app.get(JwtService).signAsync({ sub: u.id, rol: 'CLIENTE', via: 'google' }, { expiresIn: 3600 });
  return { usuarioId: u.id, clienteId: c?.id ?? null, token };
}

const carro = (tipoPanId: number, totalPanes: number) =>
  ctx.db.carro.agregar({ fechaNegocio: new Date(`${HOY}T00:00:00.000Z`), numeroDelDia: ctx.db.carro.filas.length + 1, tipoPanId, latasCompletas: 1, panesPorLata: totalPanes, totalPanes, registradoPorId: ctx.adminId });

function venta(tipoPanId: number, panesEntregados: number) {
  const v = ctx.db.venta.agregar({ turnoId: 1, cajeroId: ctx.cajeroId, fechaNegocio: new Date(`${HOY}T00:00:00.000Z`), totalCentavos: 100, metodoPago: 'EFECTIVO' });
  ctx.db.lineaVenta.agregar({ ventaId: v.id, tipoPanId, modo: 'CANTIDAD', valorIngresado: panesEntregados, panesPagados: panesEntregados, panesVendaje: 0, panesEntregados, montoCentavos: 100 });
}

const reservar = (token: string, cuerpo: Record<string, unknown>) => request(http).post('/api/portal/reservas').set('Authorization', `Bearer ${token}`).send(cuerpo);
const pedido = (cantidad: number, extra: Record<string, unknown> = {}) => ({ fecha: HOY, hora: '09:00', lineas: [{ tipoPanId: ctx.normalId, cantidad }], ...extra });
const tokenAdmin = async () => (await request(http).post('/api/auth/admin').send({ usuario: 'admin', password: ADMIN_PASSWORD }).expect(200)).body.token as string;
const servicio = () => ctx.app.get(ReservasService);

describe('Crear reservas', () => {
  it('cliente no vinculado → 403; opciones dice que no está vinculado', async () => {
    const c = await cliente('Ana', false);
    const r = await reservar(c.token, pedido(10)).expect(403);
    expect(r.body.message).toBe('Tu cuenta aún no está vinculada a tu ficha de cliente');
    const op = await request(http).get('/api/portal/reservas/opciones').set('Authorization', `Bearer ${c.token}`).expect(200);
    expect(op.body.vinculado).toBe(false);
  });

  it('opciones: hoy desde 08:30, mañana domingo hasta 11:30, y el disponible', async () => {
    const c = await cliente();
    carro(ctx.normalId, 200);
    const op = await request(http).get('/api/portal/reservas/opciones').set('Authorization', `Bearer ${c.token}`).expect(200);
    expect(op.body).toMatchObject({ activas: true, vinculado: true, maxPanes: 200 });
    expect(op.body.dias[0]).toMatchObject({ fecha: HOY, etiqueta: 'Hoy' });
    expect(op.body.dias[0].horas[0]).toBe('08:30');
    expect(op.body.dias[1]).toMatchObject({ fecha: MANANA, etiqueta: 'Mañana' });
    expect(op.body.dias[1].horas.at(-1)).toBe('11:30');
    expect(op.body.tipos[0].disponibleAprox).toBe(200);
  });

  it('reserva para hoy: nace PENDIENTE con yapa y estimado; baja el disponible público; no toca caja', async () => {
    const c = await cliente();
    carro(ctx.normalId, 200);
    const ventas = ctx.db.venta.filas.length;
    const turnos = ctx.db.turno.filas.length;
    const candados = ctx.db.candadosPedidos;
    const r = await reservar(c.token, pedido(100, { nota: 'Paso con mi hijo' })).expect(201);
    expect(r.body).toMatchObject({ estado: 'PENDIENTE', fechaRetiro: HOY, hora: '09:00', montoEstimadoCentavos: 8000, nota: 'Paso con mi hijo', puedeCancelar: true });
    expect(r.body.lineas).toEqual([{ tipoPanId: ctx.normalId, nombre: 'Pan normal', cantidad: 100, cantidadPedida: null, panesEntregados: 115, montoEstimadoCentavos: 8000 }]);
    expect(r.body.limiteEn).toBe('2026-12-19T13:30:00.000Z');
    expect(ctx.db.candadosPedidos).toBeGreaterThan(candados);
    expect(ctx.db.venta.filas.length).toBe(ventas);
    expect(ctx.db.turno.filas.length).toBe(turnos);
    const publico = await request(http).get('/api/publico/pan').expect(200);
    expect(publico.body.tipos[0].disponibleAprox).toBe(80); // 200 − 115 = 85 → 80
    expect(JSON.stringify(publico.body)).not.toContain('115');
  });

  it('sin sobreventa: la segunda reserva que no cabe recibe 409', async () => {
    carro(ctx.normalId, 200);
    await reservar((await cliente('Rosa')).token, pedido(100)).expect(201);
    const r = await reservar((await cliente('Ana')).token, pedido(100)).expect(409);
    expect(r.body.message).toBe('No hay suficiente pan normal para tu reserva. Prueba con menos o consulta en mostrador.');
    await reservar((await cliente('Luis')).token, pedido(70)).expect(201); // 70 + 10 de yapa = 80 ≤ 85
  });

  it('día futuro: se limita con el cupo (300 normales)', async () => {
    const rosa = await cliente('Rosa');
    await reservar(rosa.token, pedido(200, { fecha: MANANA, hora: '07:00' })).expect(201); // 230 con yapa
    const r = await reservar((await cliente('Ana')).token, pedido(100, { fecha: MANANA, hora: '07:00' })).expect(409);
    expect(r.body.message).toContain('No hay suficiente pan normal');
  });

  it.each([
    [{ lineas: [{ tipoPanId: 1, cantidad: 201 }] }, 400, 'Puedes reservar hasta 200 panes por reserva'],
    [{ hora: '20:00' }, 400, 'Elige una hora dentro del horario de atención (06:00–20:00)'],
    [{ hora: '08:10' }, 400, 'Reserva con al menos 30 minutos de anticipación'],
    [{ fecha: '2026-12-21' }, 400, 'Solo puedes reservar para hoy o mañana'],
    [{ lineas: [] }, 400, 'Elige al menos un tipo de pan'],
    [{ lineas: [{ tipoPanId: 99, cantidad: 5 }] }, 400, 'Tipo de pan no disponible'],
  ])('errores: %o', async (cambio, status, mensaje) => {
    carro(ctx.normalId, 500);
    const c = await cliente();
    const r = await reservar(c.token, { ...pedido(10), ...cambio }).expect(status);
    expect(r.body.message).toBe(mensaje);
  });

  it('máximo 2 activas por día; reservas pausadas', async () => {
    carro(ctx.normalId, 500);
    const c = await cliente();
    await reservar(c.token, pedido(10)).expect(201);
    await reservar(c.token, pedido(10, { hora: '10:00' })).expect(201);
    expect((await reservar(c.token, pedido(10, { hora: '11:00' })).expect(409)).body.message).toBe('Ya tienes 2 reservas para ese día');
    const admin = await tokenAdmin();
    const cfg = (await request(http).get('/api/reservas/configuracion').set('Authorization', `Bearer ${admin}`).expect(200)).body;
    expect(cfg.reservaCupoFuturo).toEqual({ [String(ctx.normalId)]: 300, [String(ctx.hamburguesaId)]: 150 });
    await request(http).put('/api/reservas/configuracion').set('Authorization', `Bearer ${admin}`).send({ ...cfg, reservasActivas: false }).expect(200);
    expect((await reservar((await cliente('Ana')).token, pedido(10)).expect(409)).body.message).toBe('Las reservas están pausadas por hoy');
  });
});

describe('Cancelar, confirmar, rechazar', () => {
  it('el cliente cancela una pendiente; otra persona no la ve; no se cancela dos veces', async () => {
    carro(ctx.normalId, 200);
    const rosa = await cliente('Rosa');
    const id = (await reservar(rosa.token, pedido(10)).expect(201)).body.id as number;
    const ana = await cliente('Ana');
    expect((await request(http).post(`/api/portal/reservas/${id}/cancelar`).set('Authorization', `Bearer ${ana.token}`).expect(404)).body.message).toBe('Reserva no encontrada');
    const r = await request(http).post(`/api/portal/reservas/${id}/cancelar`).set('Authorization', `Bearer ${rosa.token}`).expect(200);
    expect(r.body.estado).toBe('CANCELADA');
    expect((await request(http).post(`/api/portal/reservas/${id}/cancelar`).set('Authorization', `Bearer ${rosa.token}`).expect(409)).body.message).toBe('Esta reserva ya no se puede cancelar');
  });

  it('confirmar: solo pendiente, revalida el pan; una confirmada no se cancela a menos de 30 min', async () => {
    carro(ctx.normalId, 200);
    const rosa = await cliente('Rosa');
    const id = (await reservar(rosa.token, pedido(100, { hora: '10:00' })).expect(201)).body.id as number;
    const r = await servicio().confirmar(id, ctx.cajeroId);
    expect(r).toMatchObject({ estado: 'CONFIRMADA', confirmadaEn: expect.any(String) });
    await expect(servicio().confirmar(id, ctx.cajeroId)).rejects.toThrow('Esta reserva ya fue atendida por Cajero 1');
    await expect(servicio().rechazar(id, ctx.cajeroId, 'No hay pan')).rejects.toThrow('Esta reserva ya fue atendida por Cajero 1');
    ctx.reloj.fijar('2026-12-19T13:40:00Z'); // 09:40, retiro 10:00
    const tarde = await request(http).post(`/api/portal/reservas/${id}/cancelar`).set('Authorization', `Bearer ${rosa.token}`).expect(409);
    expect(tarde.body.message).toBe('Ya no puedes cancelar: faltan menos de 30 minutos. Llámanos o escríbenos por WhatsApp.');
    const caja = await servicio().cancelarPorCaja(id, ctx.cajeroId, 'El cliente llamó');
    expect(caja).toMatchObject({ estado: 'CANCELADA', motivo: 'El cliente llamó' });
  });

  it('confirmar cuando ya no alcanza: 409 con lo que falta', async () => {
    carro(ctx.normalId, 120);
    const id = (await reservar((await cliente()).token, pedido(100)).expect(201)).body.id as number; // 115
    venta(ctx.normalId, 50); // la venta de mostrador nunca se bloquea: quedan 70
    await expect(servicio().confirmar(id, ctx.cajeroId)).rejects.toThrow('No alcanza el pan: disponible 70 normal');
    const r = await servicio().rechazar(id, ctx.cajeroId, 'Se acabó el pan');
    expect(r).toMatchObject({ estado: 'RECHAZADA', motivo: 'Se acabó el pan' });
  });
});

describe('Mis reservas y vencimiento', () => {
  it('mis reservas: activas y, pasado el límite, se ven vencidas aunque la tarea no haya corrido', async () => {
    carro(ctx.normalId, 200);
    const c = await cliente();
    await reservar(c.token, pedido(10)).expect(201);
    expect((await request(http).get('/api/portal/reservas').set('Authorization', `Bearer ${c.token}`).expect(200)).body).toHaveLength(1);
    ctx.reloj.fijar('2026-12-19T14:00:00Z'); // 10:00 > límite 09:30
    expect((await request(http).get('/api/portal/reservas').set('Authorization', `Bearer ${c.token}`).expect(200)).body).toHaveLength(0);
    const historial = await request(http).get('/api/portal/reservas?estado=historial').set('Authorization', `Bearer ${c.token}`).expect(200);
    expect(historial.body[0]).toMatchObject({ estado: 'VENCIDA', puedeCancelar: false });
  });

  it('tarea: exige el secreto y es idempotente', async () => {
    carro(ctx.normalId, 200);
    await reservar((await cliente()).token, pedido(10)).expect(201);
    expect((await request(http).post('/api/tareas/vencer-reservas').expect(503)).body.message).toBe('Tareas no configuradas');
    process.env.TAREAS_SECRET = 'secreto-de-tareas-de-prueba';
    expect((await request(http).post('/api/tareas/vencer-reservas').set('Authorization', 'Bearer otro').expect(401)).body.message).toBe('Tarea no autorizada');
    const ok = () => request(http).post('/api/tareas/vencer-reservas').set('Authorization', 'Bearer secreto-de-tareas-de-prueba').expect(200);
    expect((await ok()).body).toEqual({ vencidas: 0 });
    ctx.reloj.fijar('2026-12-19T14:00:00Z');
    expect((await ok()).body).toEqual({ vencidas: 1 });
    expect((await ok()).body).toEqual({ vencidas: 0 });
    expect(ctx.db.reserva.filas[0]).toMatchObject({ estado: 'VENCIDA', cerradaPorId: null });
  });
});

describe('Admin y permisos', () => {
  it('el admin ve la lista del día con el cliente; valida la configuración; cajero sin acceso', async () => {
    carro(ctx.normalId, 200);
    await reservar((await cliente('Rosa')).token, pedido(10)).expect(201);
    const admin = await tokenAdmin();
    const lista = await request(http).get(`/api/reservas?fecha=${HOY}`).set('Authorization', `Bearer ${admin}`).expect(200);
    expect(lista.body[0]).toMatchObject({ estado: 'PENDIENTE', cliente: { nombre: 'Rosa' } });
    const cfg = (await request(http).get('/api/reservas/configuracion').set('Authorization', `Bearer ${admin}`).expect(200)).body;
    const malo = await request(http).put('/api/reservas/configuracion').set('Authorization', `Bearer ${admin}`).send({ ...cfg, reservaDiasMaximos: 7 }).expect(400);
    expect(malo.body.message).toBe('Los días máximos deben estar entre 0 y 3');
    const cajero = (await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO }).expect(200)).body.token as string;
    await request(http).get('/api/reservas/configuracion').set('Authorization', `Bearer ${cajero}`).expect(403);
    await reservar(cajero, pedido(10)).expect(403);
  });
});

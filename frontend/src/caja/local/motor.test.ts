import { describe, expect, it } from 'vitest';
import { armarVentaLocal, generarUuid, type ResultadoSyncVenta, type VentaSync } from '@el-trigal/shared';
import { ErrorApi } from '../../api/cliente';
import { AlmacenMemoria } from './almacen';
import { MotorSync } from './motor';

const tipos = [{ id: 1, precioCentavos: 80, vendajePorcentaje: 15, umbralVendajeCentavos: 1000 }];
const venta = (valor = 10): VentaSync =>
  armarVentaLocal({ uuid: generarUuid(), turnoId: 1, tipos, lineas: [{ tipoPanId: 1, modo: 'CANTIDAD', valor }], clienteId: null, metodoPago: 'EFECTIVO', creadaEnDispositivo: '2026-12-22T14:00:00.000Z', desfaseMs: 0, sinConexion: true });

/** Servidor falso: guarda por uuid (idempotente) y puede cortar la red o rechazar. */
function servidor() {
  const guardadas = new Set<string>();
  const s = {
    guardadas,
    llamadas: 0,
    caido: false,
    status: 200,
    rechazar: new Set<string>(),
    horaServidor: '2026-12-22T14:00:03.000Z',
    pedir: async <T,>(ruta: string, o: { cuerpo?: unknown } = {}): Promise<T> => {
      if (s.caido) throw new ErrorApi(0, 'No hay conexión con el servidor.');
      if (ruta === '/salud') return { ok: true, horaServidor: s.horaServidor } as T;
      s.llamadas++;
      if (s.status !== 200) throw new ErrorApi(s.status, s.status === 401 ? 'Sesión vencida' : 'Error');
      const { ventas } = o.cuerpo as { ventas: VentaSync[] };
      return ventas.map<ResultadoSyncVenta>((v) => {
        if (s.rechazar.has(v.uuid)) return { uuid: v.uuid, estado: 'RECHAZADA', motivo: 'El turno ya estaba cerrado' };
        const ya = guardadas.has(v.uuid);
        guardadas.add(v.uuid);
        return { uuid: v.uuid, estado: ya ? 'YA_EXISTIA' : 'GUARDADA' };
      }) as T;
    },
  };
  return s;
}

async function nuevoMotor(s = servidor(), almacen = new AlmacenMemoria(), ahora = () => Date.parse('2026-12-22T14:00:00.000Z')) {
  const m = new MotorSync(almacen, s.pedir as never, ahora);
  await m.iniciar();
  return { m, s, almacen };
}

describe('MotorSync', () => {
  it('mide el desfase con /salud y lo recuerda (L3)', async () => {
    const almacen = new AlmacenMemoria();
    const { m } = await nuevoMotor(servidor(), almacen);
    expect(m.desfaseMs).toBeNull();
    expect(await m.comprobarConexion()).toBe(true);
    expect(m.desfaseMs).toBe(3000);
    const otro = await nuevoMotor(servidor(), almacen);
    expect(otro.m.desfaseMs).toBe(3000); // guardado en el dispositivo
  });

  it('sin conexión la venta queda en cola; al volver se sincroniza y sale de la cola', async () => {
    const { m, s } = await nuevoMotor();
    s.caido = true;
    expect(await m.comprobarConexion()).toBe(false);
    expect(m.estado.conexion).toBe('SIN_CONEXION');
    await m.encolarVenta(1, venta());
    await m.encolarVenta(1, venta());
    expect(await m.sincronizar(1)).toBe(false);
    expect(await m.listar(1)).toHaveLength(2);
    s.caido = false;
    expect(await m.sincronizar(1)).toBe(true);
    expect(await m.listar(1)).toHaveLength(0);
    expect(s.guardadas.size).toBe(2);
    expect(m.estado.conexion).toBe('EN_LINEA');
  });

  it('lotes de hasta 50, en el orden de creación', async () => {
    const { m, s } = await nuevoMotor();
    const vs = Array.from({ length: 120 }, () => venta());
    for (const v of vs) await m.encolarVenta(1, v);
    expect((await m.listar(1)).map((e) => e.uuid)).toEqual(vs.map((v) => v.uuid));
    await m.sincronizar(1);
    expect(s.llamadas).toBe(3);
    expect(s.guardadas.size).toBe(120);
  });

  it('un corte a mitad: lo que el servidor guardó y el dispositivo no supo, al reenviar llega como YA_EXISTIA (sin duplicar)', async () => {
    const { m, s } = await nuevoMotor();
    const v = venta();
    await m.encolarVenta(1, v);
    s.guardadas.add(v.uuid); // el servidor la guardó pero la respuesta se perdió
    await m.sincronizar(1);
    expect(await m.listar(1)).toHaveLength(0);
    expect(s.guardadas.size).toBe(1);
  });

  it('lo rechazado queda en rojo con su motivo (nunca se borra en silencio)', async () => {
    const { m, s } = await nuevoMotor();
    const v = venta();
    s.rechazar.add(v.uuid);
    await m.encolarVenta(1, v);
    await m.sincronizar(1);
    expect(await m.listar(1)).toEqual([expect.objectContaining({ uuid: v.uuid, estado: 'RECHAZADA', motivo: 'El turno ya estaba cerrado' })]);
    // Lo rechazado no se reenvía
    s.llamadas = 0;
    await m.sincronizar(1);
    expect(s.llamadas).toBe(0);
  });

  it('sesión vencida (401): no borra la cola y pide el PIN', async () => {
    const { m, s } = await nuevoMotor();
    await m.encolarVenta(1, venta());
    s.status = 401;
    expect(await m.sincronizar(1)).toBe(false);
    expect(m.estado.necesitaSesion).toBe(true);
    expect(await m.listar(1)).toHaveLength(1);
  });

  it('cada cajero sincroniza solo lo suyo', async () => {
    const { m, s } = await nuevoMotor();
    await m.encolarVenta(1, venta());
    await m.encolarVenta(2, venta());
    await m.sincronizar(1);
    expect(s.guardadas.size).toBe(1);
    expect(await m.listar(2)).toHaveLength(1);
  });

  it('dos pestañas: solo una sincroniza a la vez', async () => {
    const s = servidor();
    const almacen = new AlmacenMemoria();
    const a = await nuevoMotor(s, almacen);
    const b = await nuevoMotor(s, almacen);
    await a.m.encolarVenta(1, venta());
    // La pestaña B tiene el candado (vigente)
    await almacen.tomarCandado('sync', 'pestana-b', 60_000, Date.parse('2026-12-22T14:00:00.000Z'));
    expect(await a.m.sincronizar(1)).toBe(false);
    expect(s.llamadas).toBe(0);
    await almacen.soltarCandado('sync', 'pestana-b');
    expect(await a.m.sincronizar(1)).toBe(true);
    expect(s.llamadas).toBe(1);
    void b;
  });
});

import request from 'supertest';
import type { App } from 'supertest/types';
import type { ResultadoEnvio } from '../src/outbox/cliente-make';
import { definicionPdfCierre } from '../src/cierres/definicion-pdf-cierre';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';

/** SPEC-014: cierre de día + análisis IA. Reloj falso: sábado 19/12/2026 08:00 en La Paz (12:00 UTC). */

const HOY = '2026-12-19';
let respuesta: ResultadoEnvio = { ok: true, status: 200, error: null, cuerpo: 'ok' };
const llamadas: { clave: string; cuerpo: unknown; esperaMs?: number }[] = [];
const make = {
  enviar: async (_u: string, _s: string, clave: string, cuerpo: unknown, esperaMs?: number) => {
    llamadas.push({ clave, cuerpo, esperaMs });
    return typeof respuesta === 'function' ? (respuesta as (c: unknown) => ResultadoEnvio)(cuerpo) : respuesta;
  },
};

let ctx: Contexto;
let http: App;
let admin: string;
let cajero: string;
beforeEach(async () => {
  llamadas.length = 0;
  respuesta = { ok: true, status: 200, error: null, cuerpo: 'ok' };
  process.env.MAKE_WEBHOOK_URL = 'https://hook.make.test/x';
  process.env.TAREAS_SECRET = 'secreto-tareas';
  ctx = await crearAppDePrueba({ clienteMake: make });
  http = ctx.app.getHttpServer() as App;
  admin = (await request(http).post('/api/auth/admin').send({ usuario: 'admin', password: ADMIN_PASSWORD }).expect(200)).body.token as string;
  cajero = (await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO }).expect(200)).body.token as string;
});
afterEach(async () => {
  await ctx.app.close();
  for (const k of ['MAKE_WEBHOOK_URL', 'TAREAS_SECRET', 'MAKE_CALLBACK_SECRET', 'MAKE_ANALISIS_MODO']) delete process.env[k];
});

const como = (t: string) => ({
  get: (u: string) => request(http).get(u).set('Authorization', `Bearer ${t}`),
  post: (u: string, c: object = {}) => request(http).post(u).set('Authorization', `Bearer ${t}`).send(c),
});
const tarea = (ruta: string) => request(http).post(`/api/tareas/${ruta}`).set('Authorization', 'Bearer secreto-tareas');
const vender = (lineas: object[], extra: object = {}) => como(cajero).post('/api/ventas', { lineas, clienteId: null, metodoPago: 'EFECTIVO', ...extra });

/** Día de prueba: 2 carros normal (200 panes), venta 100 normal efectivo (115 con yapa, Bs 80), 10 hamburguesa QR (Bs 9), una anulada. */
async function armarDia(cerrarTurno = true) {
  for (let i = 0; i < 2; i++) await como(cajero).post('/api/carros', { fecha: HOY, tipoPanId: ctx.normalId, latasCompletas: 5, panesPorLata: 20, panesUltimaLata: 0 }).expect(201);
  await como(cajero).post('/api/turnos/abrir', { efectivoInicialCentavos: 10000 }).expect(201);
  const rosa = (await como(cajero).post('/api/clientes', { nombre: 'Rosa Mamani', celular: '71234567' }).expect(201)).body;
  ctx.db.cliente.buscar(rosa.id).creadoEn = ctx.reloj.ahora(); // en la base real, la hora de creación es la del día
  await vender([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 100 }], { clienteId: rosa.id }).expect(201);
  await vender([{ tipoPanId: ctx.hamburguesaId, modo: 'CANTIDAD', valor: 10 }], { metodoPago: 'QR' }).expect(201);
  const mala = (await vender([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 5 }]).expect(201)).body;
  await como(admin).post(`/api/ventas/${mala.id}/anular`, { motivo: 'Se cobró a Doña Rosa dos veces' }).expect(200);
  if (cerrarTurno) await como(cajero).post('/api/turnos/cerrar', { efectivoContadoCentavos: 18000, observacion: 'Rosa pagó después' }).expect(200);
  return rosa.id as number;
}
const cerrarDia = (forzar = false) => como(admin).post('/api/admin/cierre-dia', { fecha: HOY, forzar });
const cifrasDe = (version = 1) => (ctx.db.cierreDia.filas.find((c) => c.version === version)!.consolidado as { cifras: Record<string, string> }).cifras;

function analisisCon(cifras: Record<string, string>, extra = '') {
  return {
    resumen_ejecutivo: `Vendiste ${cifras.total_bs} en ${cifras.num_ventas} ventas.${extra}`,
    hechos: [{ clave: 'total_bs', texto: `Total ${cifras.total_bs}` }],
    analisis: [`Se entregaron ${cifras.entregados_normal} panes normales y sobraron ${cifras.sobrante_normal}.`],
    decisiones_sugeridas: [{ accion: 'Mantener 2 carros de pan normal', justificacion: `El sobrante fue ${cifras.sobrante_normal}`, claves_usadas: ['sobrante_normal'], confianza: 'media' }],
    riesgos_o_alertas: [],
  };
}

/** Doble de Make en RESPUESTA_DIRECTA: a los cierres les devuelve un análisis; al resto, "ok". */
const conAnalisis = (extra: string) => (cuerpo: unknown) => {
  const cifras = (cuerpo as { cifras?: Record<string, string> }).cifras;
  return { ok: true, status: 200, error: null, cuerpo: cifras ? JSON.stringify(analisisCon(cifras, extra)) : 'ok' };
};

describe('Consolidado y cierre', () => {
  it('cifras exactas del día, sin datos personales ni textos libres (E6), y el envío CIERRE_DIA', async () => {
    const rosaId = await armarDia();
    const r = await cerrarDia().expect(200);
    expect(r.body).toMatchObject({ fecha: HOY, version: 1, estado: 'VIGENTE', forzado: false, analisis: { estado: 'PENDIENTE' } });
    const c = cifrasDe();
    expect(c).toMatchObject({
      total_bs: 'Bs 89,00',
      num_ventas: '2',
      producidos_normal: '200',
      carros_normal: '2',
      entregados_normal: '115',
      vendaje_normal: '15',
      entregados_hamburguesa: '10',
      sobrante_normal: '85',
      sobrante_hamburguesa: '-10',
      efectivo_bs: 'Bs 80,00',
      qr_bs: 'Bs 9,00',
      efectivo_pct: '90 %',
      anulaciones_cantidad: '1',
      anulaciones_bs: 'Bs 4,00',
      cliente_1: `Cliente #${rosaId}`,
      cliente_1_bs: 'Bs 80,00',
      clientes_nuevos: '1',
      ventas_con_cliente: '1',
    });
    const envio = ctx.db.envioExterno.filas.find((e) => e.tipo === 'CIERRE_DIA')!;
    expect(envio.claveIdempotencia).toBe('cierre-2026-12-19-v1');
    const texto = JSON.stringify(envio.payload);
    for (const prohibido of ['Rosa', '71234567', 'Cajero 1', 'pagó después', 'dos veces']) expect(texto).not.toContain(prohibido);
    expect(texto).toContain(`Cajero #${ctx.cajeroId}`);
    expect((envio.payload as { reenviarCorreo: boolean }).reenviarCorreo).toBe(true);
    // Make le pasa a la IA el consolidado como texto: debe ser el mismo consolidado.
    const p = envio.payload as { consolidado: unknown; consolidadoTexto: string };
    expect(JSON.parse(p.consolidadoTexto)).toEqual(p.consolidado);
  });

  it('turnos abiertos → 409; "Cerrar igual" fuerza y genera CIERRE_FORZADO; no se cierra dos veces', async () => {
    await armarDia(false);
    expect((await cerrarDia().expect(409)).body.message).toBe('Hay turnos abiertos: Cajero 1. ¿Cerrar igual?');
    const r = await cerrarDia(true).expect(200);
    expect(r.body.forzado).toBe(true);
    expect(ctx.db.envioExterno.filas.some((e) => e.subtipo === 'CIERRE_FORZADO')).toBe(true);
    expect((await cerrarDia(true).expect(409)).body.message).toBe('Ese día ya fue cerrado');
  });

  it('con el día cerrado: no se vende, no se registran carros ni se abren turnos; cerrar un turno abierto sí (C4)', async () => {
    await armarDia(false);
    await cerrarDia(true).expect(200);
    const msg = 'El día 19/12/2026 está cerrado. Pide al admin que lo reabra';
    expect((await vender([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 1 }]).expect(409)).body.message).toBe(msg);
    expect((await como(cajero).post('/api/carros', { fecha: HOY, tipoPanId: ctx.normalId, latasCompletas: 1, panesPorLata: 20, panesUltimaLata: 0 }).expect(409)).body.message).toBe(msg);
    await como(cajero).post('/api/turnos/cerrar', { efectivoContadoCentavos: 18000 }).expect(200);
    expect((await como(cajero).post('/api/turnos/abrir', { efectivoInicialCentavos: 0 }).expect(409)).body.message).toBe(msg);
  });

  it('reabrir exige motivo (que no viaja), y al volver a cerrar se crea la versión 2', async () => {
    await armarDia();
    await cerrarDia().expect(200);
    expect((await como(admin).post(`/api/cierres/${HOY}/reabrir`, { motivo: '' }).expect(400)).body.message).toBe('Escribe el motivo para reabrir el día');
    const r = await como(admin).post(`/api/cierres/${HOY}/reabrir`, { motivo: 'Faltó anular la venta de Doña Rosa' }).expect(200);
    expect(r.body.estado).toBe('REABIERTO');
    const aud = ctx.db.envioExterno.filas.find((e) => e.subtipo === 'DIA_REABIERTO')!;
    expect(JSON.stringify(aud.payload)).not.toContain('Doña Rosa');
    await vender([{ tipoPanId: ctx.normalId, modo: 'CANTIDAD', valor: 1 }]).expect(409); // el turno ya está cerrado: se reabre caja para vender
    const v2 = await cerrarDia().expect(200);
    expect(v2.body.version).toBe(2);
    const envio = ctx.db.envioExterno.filas.find((e) => e.claveIdempotencia === 'cierre-2026-12-19-v2')!;
    expect((envio.payload as { informe: { version_texto: string } }).informe.version_texto).toBe('Versión 2 (reemplaza a la anterior)');
    const detalle = await como(admin).get(`/api/cierres/${HOY}`).expect(200);
    expect(detalle.body.versiones.map((x: { version: number; estado: string }) => `${x.version}:${x.estado}`)).toEqual(['2:VIGENTE', '1:REABIERTO']);
  });
});

describe('Análisis de la IA (§5–§7)', () => {
  it('RESPUESTA_DIRECTA: espera hasta 150 s y valida el análisis correcto → VALIDADO', async () => {
    await armarDia();
    await cerrarDia().expect(200);
    respuesta = conAnalisis('') as never;
    await tarea('outbox').expect(200);
    const cierre = llamadas.find((l) => l.clave === 'cierre-2026-12-19-v1')!;
    expect(cierre.esperaMs).toBe(150_000);
    const d = await como(admin).get(`/api/cierres/${HOY}`).expect(200);
    expect(d.body.versiones[0].analisis).toMatchObject({ estado: 'VALIDADO', discrepancias: [] });
  });

  it('cifra inventada → REQUIERE_REVISION con discrepancias y AUDITORIA de alerta', async () => {
    await armarDia();
    await cerrarDia().expect(200);
    respuesta = conAnalisis(' Ganaste Bs 345,67.') as never;
    await tarea('outbox').expect(200);
    const d = await como(admin).get(`/api/cierres/${HOY}`).expect(200);
    expect(d.body.versiones[0].analisis.estado).toBe('REQUIERE_REVISION');
    expect(d.body.versiones[0].analisis.discrepancias.map((x: { valor: string }) => x.valor)).toContain('345,67');
    expect(ctx.db.envioExterno.filas.some((e) => e.subtipo === 'ANALISIS_REQUIERE_REVISION')).toBe(true);
  });

  it('sin análisis válido → NO_RECIBIDO; reintentar sin reenviar el correo, máximo 3', async () => {
    await armarDia();
    await cerrarDia().expect(200);
    // Make respondió algo que no es un análisis válido (se procesó, pero la IA falló)
    respuesta = { ok: true, status: 200, error: null, cuerpo: 'la IA no devolvió JSON' };
    await tarea('outbox').expect(200);
    expect((await como(admin).get(`/api/cierres/${HOY}`)).body.versiones[0].analisis.estado).toBe('NO_RECIBIDO');
    for (let k = 1; k <= 3; k++) {
      const r = await como(admin).post(`/api/cierres/${HOY}/reintentar-analisis`).expect(200);
      expect(r.body.analisis.reintentos).toBe(k);
      const e = ctx.db.envioExterno.filas.find((x) => x.claveIdempotencia === `cierre-2026-12-19-v1-analisis-${k}`)!;
      expect((e.payload as { reenviarCorreo: boolean }).reenviarCorreo).toBe(false);
    }
    expect((await como(admin).post(`/api/cierres/${HOY}/reintentar-analisis`).expect(409)).body.message).toBe('Ya se reintentó el análisis 3 veces');
  });

  it('CALLBACK: sin secreto 503, secreto incorrecto 401, correcto → VALIDADO', async () => {
    await armarDia();
    await cerrarDia().expect(200);
    const cuerpo = analisisCon(cifrasDe());
    await request(http).post(`/api/cierres/${HOY}/analisis`).send(cuerpo).expect(503);
    process.env.MAKE_CALLBACK_SECRET = 'secreto-callback';
    await request(http).post(`/api/cierres/${HOY}/analisis`).set('X-Trigal-Secret', 'otro').send(cuerpo).expect(401);
    const r = await request(http).post(`/api/cierres/${HOY}/analisis`).set('X-Trigal-Secret', 'secreto-callback').send(cuerpo).expect(200);
    expect(r.body).toEqual({ estado: 'VALIDADO' });
  });

  it('SPEC-016: en CALLBACK el payload lleva la URL de retorno (solo con URL_FRONTEND)', async () => {
    process.env.MAKE_ANALISIS_MODO = 'CALLBACK';
    process.env.URL_FRONTEND = 'https://el-trigal.vercel.app/';
    try {
      await armarDia();
      await cerrarDia().expect(200);
      const p = ctx.db.envioExterno.filas.find((e) => e.tipo === 'CIERRE_DIA')!.payload as { modoAnalisis: string; urlCallback?: string };
      expect(p).toMatchObject({ modoAnalisis: 'CALLBACK', urlCallback: `https://el-trigal.vercel.app/api/cierres/${HOY}/analisis` });
    } finally {
      delete process.env.URL_FRONTEND;
    }
  });

  it('PDF del backend (D1): descarga y definición con "Generado por IA"', async () => {
    await armarDia();
    await cerrarDia().expect(200);
    process.env.MAKE_CALLBACK_SECRET = 'secreto-callback';
    await request(http).post(`/api/cierres/${HOY}/analisis`).set('X-Trigal-Secret', 'secreto-callback').send(analisisCon(cifrasDe())).expect(200);
    const pdf = await como(admin).get(`/api/cierres/${HOY}/pdf`).expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    const cierre = (await como(admin).get(`/api/cierres/${HOY}`)).body.versiones[0];
    expect(JSON.stringify(definicionPdfCierre(cierre).content)).toContain('Generado por IA');
  });
});

describe('Resumen parcial (SPEC-013 §5.1, C9)', () => {
  it('cada 15 min como mínimo, máximo 2 por día, con comparación "hasta la misma hora"; no con el día cerrado', async () => {
    // Ayer: Bs 10 a las 07:00 y Bs 50 a las 18:00 → a las 08:00 solo cuenta lo de las 07:00.
    const ayer = new Date('2026-12-18T00:00:00.000Z');
    ctx.db.venta.agregar({ turnoId: 1, cajeroId: ctx.cajeroId, fechaNegocio: ayer, creadaEn: new Date('2026-12-18T11:00:00Z'), totalCentavos: 1000, metodoPago: 'EFECTIVO' });
    ctx.db.venta.agregar({ turnoId: 1, cajeroId: ctx.cajeroId, fechaNegocio: ayer, creadaEn: new Date('2026-12-18T22:00:00Z'), totalCentavos: 5000, metodoPago: 'EFECTIVO' });
    const r1 = await como(admin).post('/api/admin/resumen-parcial').expect(200);
    expect(r1.body).toMatchObject({ hasta: '08:00', envio: { estado: 'PENDIENTE' }, analisis: { estado: 'PENDIENTE' } });
    expect(r1.body.cifras.promedio_7d_total_bs).toBe('Bs 10,00');
    const envio = ctx.db.envioExterno.filas.find((e) => e.tipo === 'RESUMEN_PARCIAL')!;
    expect(envio.claveIdempotencia).toBe('parcial-2026-12-19-0800');
    expect((envio.payload as { consolidado: { meta: { tipo: string } } }).consolidado.meta.tipo).toBe('PARCIAL');
    expect((await como(admin).post('/api/admin/resumen-parcial').expect(429)).body.message).toBe('Ya enviaste un resumen a las 08:00. Podrás enviar otro a las 08:15.');
    ctx.reloj.avanzarMinutos(15);
    await como(admin).post('/api/admin/resumen-parcial').expect(200);
    ctx.reloj.avanzarMinutos(30);
    expect((await como(admin).post('/api/admin/resumen-parcial').expect(429)).body.message).toBe('Ya enviaste los 2 resúmenes parciales de hoy');
    expect(ctx.db.cierreDia.filas).toHaveLength(0); // no cierra nada
    await armarDia();
    await cerrarDia().expect(200);
    ctx.db.configuracionAutomatizacion.agregar({ maxResumenesParcialesPorDia: 5, minutosEntreResumenes: 5 } as never);
    expect((await como(admin).post('/api/admin/resumen-parcial').expect(409)).body.message).toBe('El día ya fue cerrado');
  });
});

describe('Cierre automático (tarea) y créditos', () => {
  it('a las 20:00 cierra si no hay turnos abiertos; con turno abierto espera hasta las 23:30; sin secreto 401', async () => {
    await tarea('cierre-automatico').set('Authorization', 'Bearer otro').expect(401);
    await armarDia(false);
    expect((await tarea('cierre-automatico').expect(200)).body).toEqual({ cerrados: [], pendientes: [] }); // 08:00
    ctx.reloj.fijar('2026-12-20T00:05:00Z'); // 20:05 La Paz
    expect((await tarea('cierre-automatico').expect(200)).body.pendientes[0]).toContain('turno abierto de Cajero 1');
    ctx.reloj.fijar('2026-12-20T03:31:00Z'); // 23:31
    expect((await tarea('cierre-automatico').expect(200)).body.cerrados).toEqual([HOY]);
    expect(ctx.db.cierreDia.filas[0]).toMatchObject({ forzado: true, creadoPorId: null });
    expect((await tarea('cierre-automatico').expect(200)).body.cerrados).toEqual([]); // idempotente
  });

  it('si la PC estuvo apagada, cierra el día anterior pendiente al arrancar; un día sin movimiento no se cierra', async () => {
    await armarDia();
    ctx.reloj.fijar('2026-12-20T13:00:00Z'); // domingo 09:00
    expect((await tarea('cierre-automatico').expect(200)).body.cerrados).toEqual([HOY]);
  });

  it('Automatización estima los créditos del mes y alerta al 80 %', async () => {
    await armarDia();
    await cerrarDia().expect(200);
    await tarea('outbox').expect(200);
    const l = (await como(admin).get('/api/admin/envios').expect(200)).body;
    expect(l.creditosEstimadosMes).toBe(5 + 6 + 12); // turno + anulación aprobada (correo) + cierre
    expect(l.alertaCreditos).toBe(false);
    for (let i = 0; i < 80; i++) ctx.db.envioExterno.agregar({ tipo: 'CIERRE_DIA', claveIdempotencia: `x-${i}`, payload: {}, estado: 'ENVIADO', enviadoEn: ctx.reloj.ahora() } as never);
    expect((await como(admin).get('/api/admin/envios').expect(200)).body.alertaCreditos).toBe(true);
  });
});

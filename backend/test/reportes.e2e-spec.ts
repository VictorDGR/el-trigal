import request from 'supertest';
import type { App } from 'supertest/types';
import ExcelJS from 'exceljs';
import { formatearBs, TIPOS_REPORTE, type ReporteApi, type SeccionReporte } from '@el-trigal/shared';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';
import { definicionPdf } from '../src/reportes/definicion-pdf';

let ctx: Contexto;
let http: App;
let tokenCajero: string;
let tokenAdmin: string;
let rosaId: number;
let pepeId: number;

const admin = (ruta: string) => request(http).get(ruta).set('Authorization', `Bearer ${tokenAdmin}`);
const cajero = {
  post: (ruta: string, cuerpo: object) => request(http).post(ruta).set('Authorization', `Bearer ${tokenCajero}`).send(cuerpo),
};

/** Datos en 3 días (17, 18 y 19/12, hora de La Paz) con efectivo, QR, "Ambos", clientes, carros y una anulación. */
beforeAll(async () => {
  ctx = await crearAppDePrueba();
  http = ctx.app.getHttpServer() as App;
  tokenCajero = (await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO })).body.token;
  tokenAdmin = (await request(http).post('/api/auth/admin').send({ usuario: 'admin', password: ADMIN_PASSWORD })).body.token;
  rosaId = (await cajero.post('/api/clientes', { nombre: 'Doña Rosa' })).body.id;
  pepeId = (await cajero.post('/api/clientes', { nombre: 'Don Pepe' })).body.id;
  const N = ctx.normalId;
  const H = ctx.hamburguesaId;
  const vender = async (lineas: [number, number][], metodoPago: 'EFECTIVO' | 'QR', clienteId: number | null = null) =>
    (await cajero.post('/api/ventas', { lineas: lineas.map(([tipoPanId, valor]) => ({ tipoPanId, modo: 'CANTIDAD', valor })), metodoPago, clienteId }).expect(201)).body;

  const abrirDia = async (dia: string) => {
    ctx.reloj.fijar(`${dia}T12:00:00Z`);
    await cajero.post('/api/turnos/abrir', { efectivoInicialCentavos: 10000 }).expect(201);
    await cajero.post('/api/carros', { fecha: dia, tipoPanId: N, latasCompletas: 30, panesPorLata: 20 }).expect(201); // 600
    await cajero.post('/api/carros', { fecha: dia, tipoPanId: H, latasCompletas: 10, panesPorLata: 18 }).expect(201); // 180
    ctx.reloj.fijar(`${dia}T13:00:00Z`);
  };
  const cerrarDia = (contado: number) => cajero.post('/api/turnos/cerrar', { efectivoContadoCentavos: contado }).expect(200);

  // 17/12
  await abrirDia('2026-12-17');
  await vender([[N, 100]], 'EFECTIVO', rosaId); // 8000 (100+15)
  await vender([[H, 50]], 'QR', rosaId); // 4500
  await cerrarDia(18000); // exacto
  // 18/12
  await abrirDia('2026-12-18');
  await vender([[N, 100], [H, 50]], 'QR', pepeId); // Ambos: 8000 + 4500 = 12500
  const anulada = await vender([[N, 10]], 'EFECTIVO'); // 800, se anula
  await request(http).post(`/api/ventas/${anulada.id}/anular`).set('Authorization', `Bearer ${tokenAdmin}`).send({ motivo: 'Error de prueba' }).expect(200);
  await cerrarDia(10000); // exacto (la anulada no suma)
  // 19/12: después de subir el precio del pan normal a 1,00 Bs
  await request(http).patch(`/api/tipos-pan/${N}`).set('Authorization', `Bearer ${tokenAdmin}`).send({ precioCentavos: 100 }).expect(200);
  await abrirDia('2026-12-19');
  await vender([[N, 100]], 'EFECTIVO', rosaId); // 10000 (100+15)
  await vender([[H, 10]], 'EFECTIVO'); // 900
  await cerrarDia(20000); // esperado 10000 + 10900 = 20900 → −900
});
afterAll(async () => ctx.app.close());

const RANGO = 'desde=2026-12-17&hasta=2026-12-19';

function verificarEfectivoMasQr(s: SeccionReporte) {
  if (!s.columnas.some((c) => c.clave === 'efectivo')) return;
  for (const f of [...s.filas, ...(s.totales ? [s.totales] : [])]) {
    expect(Number(f.efectivo) + Number(f.qr)).toBe(Number(f.total));
  }
}

describe('Ventas (§3) con filtros combinados', () => {
  const ids = (body: { id: number }[]) => body.map((v) => v.id).sort((a, b) => a - b);

  it('rango completo trae válidas y anuladas; estado filtra', async () => {
    expect((await admin(`/api/ventas?${RANGO}`).expect(200)).body).toHaveLength(6);
    expect((await admin(`/api/ventas?${RANGO}&estado=ANULADA`)).body).toHaveLength(1);
    expect((await admin(`/api/ventas?${RANGO}&estado=VALIDA`)).body).toHaveLength(5);
  });

  it('solo QR del cliente X en el rango (filtros combinados)', async () => {
    const r = (await admin(`/api/ventas?${RANGO}&metodoPago=QR&clienteId=${rosaId}`).expect(200)).body;
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ metodoPago: 'QR', clienteNombre: 'Doña Rosa', totalCentavos: 4500 });
    expect(ids((await admin(`/api/ventas?${RANGO}&clienteId=${rosaId}&metodoPago=EFECTIVO`)).body)).toHaveLength(2);
    expect((await admin(`/api/ventas?desde=2026-12-18&hasta=2026-12-18&clienteId=${rosaId}`)).body).toHaveLength(0);
  });

  it('filtro por tipo: la venta "Ambos" aporta solo la parte de ese tipo', async () => {
    const r = (await admin(`/api/ventas?desde=2026-12-18&hasta=2026-12-18&tipoPanId=${ctx.hamburguesaId}`).expect(200)).body;
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ totalCentavos: 4500, totalPanesEntregados: 50 });
    expect(r[0].lineas).toHaveLength(1);
  });

  it('?fecha= de SPEC-006 sigue funcionando; filtros inválidos → 400', async () => {
    expect((await admin('/api/ventas?fecha=2026-12-17')).body).toHaveLength(2);
    expect((await admin('/api/ventas?desde=2026-01-01&hasta=2027-06-01').expect(400)).body.message).toBe('El rango no puede ser mayor a 366 días');
    await admin('/api/ventas?metodoPago=TARJETA').expect(400);
  });
});

describe('Reportes', () => {
  it.each(TIPOS_REPORTE)('%s: Efectivo + QR = Total en filas y totales; encabezado y rango', async (tipo) => {
    const r: ReporteApi = (await admin(`/api/reportes/${tipo}?${RANGO}`).expect(200)).body;
    expect(r).toMatchObject({ tipo, desde: '2026-12-17', hasta: '2026-12-19' });
    expect(r.secciones.length).toBeGreaterThan(0);
    r.secciones.forEach(verificarEfectivoMasQr);
  });

  it('ventas por día: excluye anuladas y cuadra con la suma de ventas válidas', async () => {
    const s = (await admin(`/api/reportes/ventas-por-dia?${RANGO}`)).body.secciones[0];
    expect(s.filas).toEqual([
      { fecha: '2026-12-17', ventas: 2, efectivo: 8000, qr: 4500, total: 12500 },
      { fecha: '2026-12-18', ventas: 1, efectivo: 0, qr: 12500, total: 12500 },
      { fecha: '2026-12-19', ventas: 2, efectivo: 10900, qr: 0, total: 10900 },
    ]);
    expect(s.totales).toEqual({ fecha: 'Total', ventas: 5, efectivo: 18900, qr: 17000, total: 35900 });
  });

  it('cambiar el precio no altera los reportes de días anteriores (17 y 18 siguen a 0,80)', async () => {
    const s = (await admin(`/api/reportes/ventas-por-tipo?desde=2026-12-17&hasta=2026-12-18`)).body.secciones[0];
    expect(s.filas[0]).toMatchObject({ tipo: 'Normal', pagados: 200, vendaje: 30, entregados: 230, total: 16000 });
    const hoy = (await admin('/api/reportes/ventas-por-tipo?desde=2026-12-19&hasta=2026-12-19')).body.secciones[0];
    expect(hoy.filas[0]).toMatchObject({ tipo: 'Normal', pagados: 100, total: 10000 });
  });

  it('por tipo con filtro de tipo y por método', async () => {
    const t = (await admin(`/api/reportes/ventas-por-tipo?${RANGO}&tipoPanId=${ctx.hamburguesaId}`)).body;
    expect(t.secciones[0].filas).toEqual([{ tipo: 'Hamburguesa', pagados: 110, vendaje: 0, entregados: 110, efectivo: 900, qr: 9000, total: 9900 }]);
    expect(t.filtros[0]).toContain('Hamburguesa');
    const m = (await admin(`/api/reportes/por-metodo-pago?${RANGO}`)).body.secciones;
    expect(m[0].filas.map((f: { metodo: string; total: number }) => [f.metodo, f.total])).toEqual([['Efectivo', 18900], ['QR', 17000]]);
    expect(m[1].filas).toHaveLength(5);
    expect(m[1].filas[0]).toMatchObject({ cliente: 'Doña Rosa', cajero: 'Cajero 1', metodo: 'Efectivo' });
  });

  it('por cliente: ranking por monto (sin "Sin cliente")', async () => {
    const s = (await admin(`/api/reportes/por-cliente?${RANGO}`)).body.secciones[0];
    expect(s.filas.map((f: { cliente: string; compras: number; total: number }) => [f.cliente, f.compras, f.total])).toEqual([
      ['Doña Rosa', 3, 22500],
      ['Don Pepe', 1, 12500],
    ]);
  });

  it('por cajero / turnos: turnos con su diferencia y ventas por cajero', async () => {
    const [turnos, ventas] = (await admin(`/api/reportes/por-cajero?${RANGO}`)).body.secciones;
    expect(turnos.filas).toHaveLength(3);
    expect(turnos.filas[2]).toMatchObject({ esperado: 20900, contado: 20000, diferencia: -900 });
    expect(ventas.filas).toEqual([{ cajero: 'Cajero 1', ventas: 5, efectivo: 18900, qr: 17000, total: 35900 }]);
  });

  it('producción y sobrante por día y tipo (la anulada no cuenta como entregada)', async () => {
    const s = (await admin(`/api/reportes/produccion?${RANGO}`)).body.secciones[0];
    expect(s.filas.find((f: { fecha: string; tipo: string }) => f.fecha === '2026-12-18' && f.tipo === 'Normal')).toEqual({
      fecha: '2026-12-18', tipo: 'Normal', carros: 1, producido: 600, entregado: 115, sobrante: 485,
    });
    expect(s.totales).toMatchObject({ carros: 6, producido: 2340, entregado: 455, sobrante: 1885 }); // 165 + 165 + 125
  });

  it('anulaciones: venta anulada con motivo, solicitante y aprobador', async () => {
    const s = (await admin(`/api/reportes/anulaciones?${RANGO}`)).body.secciones[0];
    expect(s.filas).toHaveLength(1);
    expect(s.filas[0]).toMatchObject({ total: 800, efectivo: 800, motivo: 'Error de prueba', solicito: 'Administrador', aprobo: 'Administrador' });
  });

  it('reporte desconocido → 404; el cajero no tiene acceso (403)', async () => {
    expect((await admin('/api/reportes/inventado').expect(404)).body.message).toBe('Reporte no encontrado');
    await request(http).get('/api/reportes/ventas-por-dia').set('Authorization', `Bearer ${tokenCajero}`).expect(403);
  });
});

describe('Pantalla, PDF y Excel coinciden', () => {
  it.each(TIPOS_REPORTE)('%s: los totales del Excel son los mismos que en pantalla', async (tipo) => {
    const r: ReporteApi = (await admin(`/api/reportes/${tipo}?${RANGO}`)).body;
    const resp = await admin(`/api/reportes/${tipo}/excel?${RANGO}`).buffer(true).parse((res, cb) => {
      const partes: Buffer[] = [];
      res.on('data', (p: Buffer) => partes.push(p));
      res.on('end', () => cb(null, Buffer.concat(partes)));
    }).expect(200);
    expect(resp.headers['content-type']).toContain('spreadsheetml');
    expect(resp.headers['content-disposition']).toContain(`el-trigal_${tipo}_2026-12-17_2026-12-19.xlsx`);

    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(resp.body as never);
    expect(libro.worksheets).toHaveLength(r.secciones.length);
    libro.worksheets.forEach((hoja, i) => {
      const s = r.secciones[i]!;
      expect(hoja.getCell('A1').value).toBe('Panadería El Trigal');
      if (!s.totales) return;
      const ultima = hoja.getRow(hoja.rowCount);
      s.columnas.forEach((c, j) => {
        if (c.tipo !== 'dinero' && c.tipo !== 'entero') return;
        const v = s.totales![c.clave];
        if (v === null || v === undefined) return;
        const enExcel = ultima.getCell(j + 1).value as number;
        expect(c.tipo === 'dinero' ? Math.round(enExcel * 100) : enExcel).toBe(v);
      });
    });
  });

  it('el PDF lleva el encabezado y los mismos totales formateados', async () => {
    const r: ReporteApi = (await admin(`/api/reportes/ventas-por-dia?${RANGO}`)).body;
    const texto = JSON.stringify(definicionPdf(r).content);
    expect(texto).toContain('Panadería El Trigal');
    expect(texto).toContain('Ventas por día');
    expect(texto).toContain('Del 17/12/2026 al 19/12/2026');
    for (const v of [35900, 18900, 17000]) expect(texto).toContain(formatearBs(v));

    const pdf = await admin(`/api/reportes/ventas-por-dia/pdf?${RANGO}`).buffer(true).parse((res, cb) => {
      const partes: Buffer[] = [];
      res.on('data', (p: Buffer) => partes.push(p));
      res.on('end', () => cb(null, Buffer.concat(partes)));
    }).expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });
});

describe('Panes, inicio y clientes', () => {
  it('PATCH /api/tipos-pan/:id: solo admin, valida y responde el tipo actualizado', async () => {
    await request(http).patch(`/api/tipos-pan/${ctx.hamburguesaId}`).set('Authorization', `Bearer ${tokenCajero}`).send({ precioCentavos: 100 }).expect(403);
    const r = await request(http).patch(`/api/tipos-pan/${ctx.hamburguesaId}`).set('Authorization', `Bearer ${tokenAdmin}`).send({ panesPorLata: 20 }).expect(200);
    expect(r.body).toMatchObject({ nombre: 'Pan hamburguesa', precioCentavos: 90, panesPorLata: 20 });
    await request(http).patch(`/api/tipos-pan/${ctx.hamburguesaId}`).set('Authorization', `Bearer ${tokenAdmin}`).send({ vendajePorcentaje: 101 }).expect(400);
    await request(http).patch('/api/tipos-pan/999').set('Authorization', `Bearer ${tokenAdmin}`).send({ precioCentavos: 1 }).expect(404);
  });

  it('GET /api/admin/resumen: totales del día (válidas) y pendientes', async () => {
    const r = (await admin('/api/admin/resumen?fecha=2026-12-18').expect(200)).body;
    expect(r).toEqual({ fecha: '2026-12-18', ventas: 1, totalCentavos: 12500, efectivoCentavos: 0, qrCentavos: 12500, anulacionesPendientes: 0 });
  });

  it('clientes con rango: compras, total y última visita', async () => {
    const r = (await admin(`/api/clientes?${RANGO}`).expect(200)).body;
    expect(r[0]).toMatchObject({ nombre: 'Doña Rosa', compras: 3, totalCentavos: 22500, ultimaVisita: '2026-12-19T13:00:00.000Z' });
    expect(r[1]).toMatchObject({ nombre: 'Don Pepe', compras: 1, totalCentavos: 12500 });
    const soloDia17 = (await admin('/api/clientes?desde=2026-12-17&hasta=2026-12-17')).body;
    expect(soloDia17.find((c: { nombre: string }) => c.nombre === 'Don Pepe')).toMatchObject({ compras: 0, totalCentavos: 0, ultimaVisita: null });
  });
});

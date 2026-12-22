import request from 'supertest';
import type { App } from 'supertest/types';
import { NEGOCIO_POR_DEFECTO } from '@el-trigal/shared';
import { Contexto, crearAppDePrueba } from './app-de-prueba';

/** SPEC-010 Etapa A: endpoints públicos de la portada. */

let ctx: Contexto;
let http: App;
const HOY = new Date('2026-12-19T00:00:00.000Z'); // reloj falso: 19/12/2026 08:00 en La Paz

beforeEach(async () => {
  ctx = await crearAppDePrueba();
  http = ctx.app.getHttpServer() as App;
});
afterEach(async () => ctx.app.close());

function carro(tipoPanId: number, totalPanes: number, fecha = HOY) {
  ctx.db.carro.agregar({ fechaNegocio: fecha, numeroDelDia: ctx.db.carro.filas.length + 1, tipoPanId, latasCompletas: 1, panesPorLata: totalPanes, totalPanes, registradoPorId: ctx.adminId });
}

function venta(tipoPanId: number, panesEntregados: number, estado: 'VALIDA' | 'ANULADA' = 'VALIDA') {
  const v = ctx.db.venta.agregar({ turnoId: 1, cajeroId: ctx.cajeroId, fechaNegocio: HOY, totalCentavos: 5000, metodoPago: 'EFECTIVO', estado });
  ctx.db.lineaVenta.agregar({ ventaId: v.id, tipoPanId, modo: 'CANTIDAD', valorIngresado: panesEntregados, panesPagados: panesEntregados, panesVendaje: 0, panesEntregados, montoCentavos: 5000 });
}

describe('GET /api/publico/pan', () => {
  it('es público y redondea hacia abajo a decenas; sin carros → null (consultar en mostrador)', async () => {
    carro(ctx.normalId, 200);
    venta(ctx.normalId, 73); // quedan 127
    venta(ctx.normalId, 50, 'ANULADA'); // no descuenta
    const r = await request(http).get('/api/publico/pan').expect(200);
    expect(r.body.tipos).toEqual([
      { id: ctx.normalId, nombre: 'Pan normal', precioCentavos: 80, vendajePorcentaje: 15, umbralVendajeCentavos: 1000, disponibleAprox: 120 },
      { id: ctx.hamburguesaId, nombre: 'Pan hamburguesa', precioCentavos: 90, vendajePorcentaje: 0, umbralVendajeCentavos: 0, disponibleAprox: null },
    ]);
  });

  it('menos de 10 o negativo → null', async () => {
    carro(ctx.normalId, 20);
    venta(ctx.normalId, 11); // quedan 9
    carro(ctx.hamburguesaId, 18);
    venta(ctx.hamburguesaId, 30); // −12
    const r = await request(http).get('/api/publico/pan').expect(200);
    expect(r.body.tipos.map((t: { disponibleAprox: number | null }) => t.disponibleAprox)).toEqual([null, null]);
  });

  it('carros de otro día no cuentan; los tipos inactivos no aparecen', async () => {
    carro(ctx.normalId, 300, new Date('2026-12-18T00:00:00.000Z'));
    ctx.db.tipoPan.buscar(ctx.hamburguesaId).activo = false;
    const r = await request(http).get('/api/publico/pan').expect(200);
    expect(r.body.tipos).toHaveLength(1);
    expect(r.body.tipos[0].disponibleAprox).toBeNull();
  });

  it('no expone cifras exactas ni montos: solo estas claves; hora al minuto', async () => {
    carro(ctx.normalId, 137);
    const r = await request(http).get('/api/publico/pan').expect(200);
    expect(Object.keys(r.body).sort()).toEqual(['actualizadoEn', 'tipos']);
    expect(Object.keys(r.body.tipos[0]).sort()).toEqual(['disponibleAprox', 'id', 'nombre', 'precioCentavos', 'umbralVendajeCentavos', 'vendajePorcentaje']);
    expect(JSON.stringify(r.body)).not.toContain('137');
    expect(r.body.actualizadoEn).toMatch(/:00\.000Z$/);
  });
});

describe('GET /api/publico/negocio', () => {
  it('sin fila guardada devuelve los valores por defecto', async () => {
    const r = await request(http).get('/api/publico/negocio').expect(200);
    expect(r.body).toEqual({ ...NEGOCIO_POR_DEFECTO, fotos: [] });
  });

  it('devuelve la configuración guardada y la lista de fotos sin bytes', async () => {
    ctx.db.configuracionNegocio.agregar({ ...NEGOCIO_POR_DEFECTO, heroTitulo: 'Pan rico de Potosí', heroDestacado: 'rico', whatsapp: '59171234567' } as never);
    ctx.db.fotoNegocio.agregar({ categoria: 'LOCAL', mime: 'image/webp', datos: Buffer.from('x'), ancho: 800, alto: 600, version: 'abc', textoAlternativo: 'Nuestro horno' } as never);
    const r = await request(http).get('/api/publico/negocio').expect(200);
    expect(r.body).toMatchObject({ heroTitulo: 'Pan rico de Potosí', heroDestacado: 'rico', whatsapp: '59171234567' });
    expect(r.body.fotos).toEqual([{ id: 1, categoria: 'LOCAL', tipoPanId: null, ancho: 800, alto: 600, textoAlternativo: 'Nuestro horno', url: '/api/publico/fotos/1?v=abc' }]);
  });
});

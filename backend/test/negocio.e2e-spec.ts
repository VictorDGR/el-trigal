import request from 'supertest';
import type { App } from 'supertest/types';
import { NEGOCIO_POR_DEFECTO } from '@el-trigal/shared';
import { leerImagen } from '../src/negocio/imagen';
import { ADMIN_PASSWORD, Contexto, crearAppDePrueba, PIN_CAJERO } from './app-de-prueba';

/** SPEC-010 Etapa B: Página del negocio y fotos. */

/** WebP mínimo (cabecera VP8X) con las medidas pedidas, relleno hasta `bytes`. */
function webp(ancho: number, alto: number, bytes = 200): Buffer {
  const b = Buffer.alloc(Math.max(bytes, 30));
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WEBPVP8X', 8, 'ascii');
  b.writeUInt32LE(10, 16);
  b.writeUIntLE(ancho - 1, 24, 3);
  b.writeUIntLE(alto - 1, 27, 3);
  return b;
}

/** JPEG mínimo con un marcador APP0 y luego SOF0 con las medidas. */
function jpeg(ancho: number, alto: number): Buffer {
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, alto >> 8, alto & 255, ancho >> 8, ancho & 255, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
}

describe('leerImagen', () => {
  it('lee WebP VP8X, VP8 y VP8L y JPEG; rechaza PNG y basura', () => {
    expect(leerImagen(webp(1600, 900))).toEqual({ mime: 'image/webp', ancho: 1600, alto: 900 });
    const vp8 = Buffer.alloc(40);
    vp8.write('RIFF', 0, 'ascii');
    vp8.write('WEBPVP8 ', 8, 'ascii');
    vp8.set([0x9d, 0x01, 0x2a], 23);
    vp8.writeUInt16LE(800, 26);
    vp8.writeUInt16LE(600, 28);
    expect(leerImagen(vp8)).toEqual({ mime: 'image/webp', ancho: 800, alto: 600 });
    const vp8l = Buffer.alloc(40);
    vp8l.write('RIFF', 0, 'ascii');
    vp8l.write('WEBPVP8L', 8, 'ascii');
    vp8l[20] = 0x2f;
    // ancho 100 (99 = 0x63), alto 50 (49): bits 0-13 ancho-1, 14-27 alto-1
    const v = 99 | (49 << 14);
    vp8l.writeUInt32LE(v, 21);
    expect(leerImagen(vp8l)).toEqual({ mime: 'image/webp', ancho: 100, alto: 50 });
    expect(leerImagen(jpeg(1200, 800))).toEqual({ mime: 'image/jpeg', ancho: 1200, alto: 800 });
    expect(leerImagen(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]))).toBeNull();
    expect(leerImagen(Buffer.from('hola mundo, no soy una imagen'))).toBeNull();
  });
});

let ctx: Contexto;
let http: App;
let admin: string;
beforeEach(async () => {
  ctx = await crearAppDePrueba();
  http = ctx.app.getHttpServer() as App;
  admin = (await request(http).post('/api/auth/admin').send({ usuario: 'admin', password: ADMIN_PASSWORD }).expect(200)).body.token as string;
});
afterEach(async () => ctx.app.close());

const subir = (cuerpo: Buffer, consulta: string, tipo = 'image/webp', token = admin) =>
  request(http).post(`/api/negocio/fotos?${consulta}`).set('Authorization', `Bearer ${token}`).set('Content-Type', tipo).send(cuerpo);

describe('Página del negocio', () => {
  it('el admin guarda la configuración y la portada la muestra', async () => {
    const r = await request(http)
      .put('/api/negocio')
      .set('Authorization', `Bearer ${admin}`)
      .send({ ...NEGOCIO_POR_DEFECTO, heroTitulo: 'El pan más rico de Potosí', heroDestacado: 'más rico', whatsapp: '7389 1331', direccion: 'Calle Bolívar 123' })
      .expect(200);
    expect(r.body).toMatchObject({ heroTitulo: 'El pan más rico de Potosí', whatsapp: '59173891331', direccion: 'Calle Bolívar 123' });
    expect(r.body.actualizadoEn).toEqual(expect.any(String));
    const publico = await request(http).get('/api/publico/negocio').expect(200);
    expect(publico.body).toMatchObject({ heroDestacado: 'más rico', whatsapp: '59173891331' });
    expect(ctx.db.configuracionNegocio.filas[0]).toMatchObject({ actualizadoPorId: ctx.adminId });
  });

  it('valida con mensajes en español', async () => {
    const r = await request(http).put('/api/negocio').set('Authorization', `Bearer ${admin}`).send({ ...NEGOCIO_POR_DEFECTO, heroDestacado: 'baguette' }).expect(400);
    expect(r.body.message).toBe('La palabra destacada debe estar dentro del título');
  });

  it('cajero → 403', async () => {
    const cajero = (await request(http).post('/api/auth/pin').send({ cajeroId: ctx.cajeroId, pin: PIN_CAJERO }).expect(200)).body.token as string;
    await request(http).put('/api/negocio').set('Authorization', `Bearer ${cajero}`).send(NEGOCIO_POR_DEFECTO).expect(403);
    await subir(webp(10, 10), 'categoria=LOCAL&alt=Horno', 'image/webp', cajero).expect(403);
  });
});

describe('Fotos', () => {
  it('sube una foto del local y se sirve con caché, ETag y 304', async () => {
    const bytes = webp(1200, 800, 5000);
    const r = await subir(bytes, 'categoria=LOCAL&alt=' + encodeURIComponent('Nuestro horno de leña')).expect(201);
    expect(r.body).toMatchObject({ categoria: 'LOCAL', tipoPanId: null, ancho: 1200, alto: 800, textoAlternativo: 'Nuestro horno de leña' });
    expect(r.body.url).toMatch(/^\/api\/publico\/fotos\/\d+\?v=[0-9a-f]{12}$/);

    const foto = await request(http).get(r.body.url).buffer(true).parse((res, cb) => {
      const partes: Buffer[] = [];
      res.on('data', (c: Buffer) => partes.push(c));
      res.on('end', () => cb(null, Buffer.concat(partes)));
    }).expect(200);
    expect(foto.headers['content-type']).toBe('image/webp');
    expect(foto.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(Buffer.compare(foto.body as Buffer, bytes)).toBe(0);
    await request(http).get(r.body.url).set('If-None-Match', foto.headers.etag as string).expect(304);
  });

  it('formato, peso, medidas y descripción', async () => {
    expect((await subir(Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]), 'categoria=LOCAL&alt=Horno', 'image/png').expect(415)).body.message).toBe('Formato no permitido: usa JPG o WebP');
    expect((await subir(webp(800, 600, 360 * 1024), 'categoria=LOCAL&alt=Horno').expect(413)).body.message).toBe('La foto pesa demasiado (máximo 350 KB). Vuelve a elegirla para optimizarla.');
    expect((await subir(webp(800, 600, 5 * 1024 * 1024), 'categoria=LOCAL&alt=Horno').expect(413)).body.message).toBe('La foto pesa demasiado (máximo 350 KB). Vuelve a elegirla para optimizarla.');
    expect((await subir(webp(2000, 600), 'categoria=LOCAL&alt=Horno').expect(400)).body.message).toBe('La foto mide más de 1600 px de lado');
    expect((await subir(webp(800, 600), 'categoria=LOCAL&alt=').expect(400)).body.message).toBe('Escribe una descripción de la foto');
    expect((await subir(webp(800, 600), 'categoria=PAN&alt=Pan').expect(400)).body.message).toBe('Elige el tipo de pan');
    await subir(jpeg(800, 600), 'categoria=LOCAL&alt=Mostrador', 'image/jpeg').expect(201);
  });

  it('límites: 2 por pan y 8 del local', async () => {
    for (let i = 0; i < 2; i++) await subir(webp(600, 600), `categoria=PAN&tipoPanId=${ctx.normalId}&alt=Pan%20normal`).expect(201);
    expect((await subir(webp(600, 600), `categoria=PAN&tipoPanId=${ctx.normalId}&alt=Pan%20normal`).expect(409)).body.message).toBe('Ese pan ya tiene 2 fotos');
    await subir(webp(600, 600), `categoria=PAN&tipoPanId=${ctx.hamburguesaId}&alt=Hamburguesa`).expect(201);
    for (let i = 0; i < 8; i++) await subir(webp(600, 600), 'categoria=LOCAL&alt=Local').expect(201);
    expect((await subir(webp(600, 600), 'categoria=LOCAL&alt=Local').expect(409)).body.message).toBe('Ya hay 8 fotos del local: borra una antes de subir otra');
  });

  it('editar descripción y orden; borrar; inexistente → 404', async () => {
    const id = (await subir(webp(600, 600), 'categoria=LOCAL&alt=Local').expect(201)).body.id as number;
    const r = await request(http).patch(`/api/negocio/fotos/${id}`).set('Authorization', `Bearer ${admin}`).send({ textoAlternativo: 'La entrada del local', orden: 3 }).expect(200);
    expect(r.body.textoAlternativo).toBe('La entrada del local');
    await request(http).delete(`/api/negocio/fotos/${id}`).set('Authorization', `Bearer ${admin}`).expect(200);
    expect((await request(http).get(`/api/publico/fotos/${id}`).expect(404)).body.message).toBe('Foto no encontrada');
    await request(http).delete(`/api/negocio/fotos/${id}`).set('Authorization', `Bearer ${admin}`).expect(404);
  });
});

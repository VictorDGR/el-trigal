import { createHash } from 'node:crypto';
import { ConflictException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import {
  NEGOCIO_POR_DEFECTO,
  type ConfiguracionNegocioEntrada,
  type FotoNegocioApi,
  type NegocioPublicoApi,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { ErrorValidacion } from '../comun/validar-con.pipe';
import { PublicoService } from '../publico/publico.service';
import { leerImagen } from './imagen';

export const MAX_BYTES_FOTO = 350 * 1024;
export const MAX_LADO_FOTO = 1600;
export const MAX_FOTOS_LOCAL = 8;
export const MAX_FOTOS_POR_PAN = 2;

export const MENSAJES_FOTO = {
  noEncontrada: 'Foto no encontrada',
  formato: 'Formato no permitido: usa JPG o WebP',
  pesada: 'La foto pesa demasiado (máximo 350 KB). Vuelve a elegirla para optimizarla.',
  grande: `La foto mide más de ${MAX_LADO_FOTO} px de lado`,
  sinDescripcion: 'Escribe una descripción de la foto',
  sinTipo: 'Elige el tipo de pan',
  categoria: 'Categoría de foto no válida',
  limiteLocal: `Ya hay ${MAX_FOTOS_LOCAL} fotos del local: borra una antes de subir otra`,
  limitePan: `Ese pan ya tiene ${MAX_FOTOS_POR_PAN} fotos`,
} as const;

export class FotoPesadaException extends HttpException {
  constructor() {
    super(MENSAJES_FOTO.pesada, HttpStatus.PAYLOAD_TOO_LARGE);
  }
}
class FormatoException extends HttpException {
  constructor() {
    super(MENSAJES_FOTO.formato, HttpStatus.UNSUPPORTED_MEDIA_TYPE);
  }
}

const SIN_BYTES = { id: true, categoria: true, tipoPanId: true, ancho: true, alto: true, textoAlternativo: true, version: true } as const;
const aFotoApi = (f: { id: number; categoria: 'PAN' | 'LOCAL'; tipoPanId: number | null; ancho: number; alto: number; textoAlternativo: string; version: string }): FotoNegocioApi => ({
  id: f.id,
  categoria: f.categoria,
  tipoPanId: f.tipoPanId,
  ancho: f.ancho,
  alto: f.alto,
  textoAlternativo: f.textoAlternativo,
  url: `/api/publico/fotos/${f.id}?v=${f.version}`,
});

function textoAlternativo(alt: unknown): string {
  const t = typeof alt === 'string' ? alt.trim() : '';
  if (t.length < 3 || t.length > 150) throw new ErrorValidacion(MENSAJES_FOTO.sinDescripcion);
  return t;
}

/** "Página del negocio" del admin (SPEC-010 §5–6.4). Las fotos van en la base (E2). */
@Injectable()
export class NegocioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly publico: PublicoService,
  ) {}

  async obtener(): Promise<NegocioPublicoApi & { actualizadoEn: string | null }> {
    const [datos, fila] = await Promise.all([
      this.publico.negocio(),
      this.prisma.configuracionNegocio.findUnique({ where: { id: 1 }, select: { actualizadoEn: true } }),
    ]);
    return { ...datos, actualizadoEn: fila?.actualizadoEn.toISOString() ?? null };
  }

  async guardar(d: ConfiguracionNegocioEntrada, adminId: number): Promise<NegocioPublicoApi & { actualizadoEn: string | null }> {
    const datos = { ...d, horario: d.horario as unknown as object[], actualizadoPorId: adminId };
    const existe = await this.prisma.configuracionNegocio.findUnique({ where: { id: 1 }, select: { id: true } });
    if (existe) await this.prisma.configuracionNegocio.update({ where: { id: 1 }, data: datos });
    else await this.prisma.configuracionNegocio.create({ data: { id: 1, ...NEGOCIO_POR_DEFECTO, ...datos } });
    return this.obtener();
  }

  async subirFoto(
    cuerpo: unknown,
    consulta: { categoria?: unknown; tipoPanId?: unknown; alt?: unknown },
    adminId: number,
  ): Promise<FotoNegocioApi> {
    const categoria = consulta.categoria;
    if (categoria !== 'PAN' && categoria !== 'LOCAL') throw new ErrorValidacion(MENSAJES_FOTO.categoria);
    const alt = textoAlternativo(consulta.alt);
    if (!Buffer.isBuffer(cuerpo) || cuerpo.length === 0) throw new FormatoException();
    if (cuerpo.length > MAX_BYTES_FOTO) throw new FotoPesadaException();
    const imagen = leerImagen(cuerpo);
    if (!imagen) throw new FormatoException();
    if (imagen.ancho > MAX_LADO_FOTO || imagen.alto > MAX_LADO_FOTO || imagen.ancho < 1 || imagen.alto < 1) throw new ErrorValidacion(MENSAJES_FOTO.grande);

    let tipoPanId: number | null = null;
    if (categoria === 'PAN') {
      tipoPanId = Number(consulta.tipoPanId);
      const tipo = Number.isInteger(tipoPanId) && tipoPanId > 0 ? await this.prisma.tipoPan.findUnique({ where: { id: tipoPanId }, select: { id: true } }) : null;
      if (!tipo) throw new ErrorValidacion(MENSAJES_FOTO.sinTipo);
      if ((await this.prisma.fotoNegocio.count({ where: { categoria: 'PAN', tipoPanId } })) >= MAX_FOTOS_POR_PAN) throw new ConflictException(MENSAJES_FOTO.limitePan);
    } else if ((await this.prisma.fotoNegocio.count({ where: { categoria: 'LOCAL' } })) >= MAX_FOTOS_LOCAL) {
      throw new ConflictException(MENSAJES_FOTO.limiteLocal);
    }

    const orden = await this.prisma.fotoNegocio.count({ where: { categoria, tipoPanId } });
    const foto = await this.prisma.fotoNegocio.create({
      data: {
        categoria,
        tipoPanId,
        mime: imagen.mime,
        datos: new Uint8Array(cuerpo),
        ancho: imagen.ancho,
        alto: imagen.alto,
        version: createHash('sha256').update(cuerpo).digest('hex').slice(0, 12),
        textoAlternativo: alt,
        orden,
        creadaPorId: adminId,
      },
      select: SIN_BYTES,
    });
    return aFotoApi(foto);
  }

  async editarFoto(id: number, d: { textoAlternativo?: unknown; orden?: unknown }): Promise<FotoNegocioApi> {
    await this.exigir(id);
    const data: { textoAlternativo?: string; orden?: number } = {};
    if (d.textoAlternativo !== undefined) data.textoAlternativo = textoAlternativo(d.textoAlternativo);
    if (d.orden !== undefined) {
      if (typeof d.orden !== 'number' || !Number.isInteger(d.orden) || d.orden < 0 || d.orden > 100) throw new ErrorValidacion('Orden no válido');
      data.orden = d.orden;
    }
    if (Object.keys(data).length === 0) throw new ErrorValidacion('No hay cambios para guardar');
    return aFotoApi(await this.prisma.fotoNegocio.update({ where: { id }, data, select: SIN_BYTES }));
  }

  async borrarFoto(id: number): Promise<{ ok: true }> {
    await this.exigir(id);
    await this.prisma.fotoNegocio.delete({ where: { id } });
    return { ok: true };
  }

  /** Bytes para GET /api/publico/fotos/:id. */
  async bytes(id: number): Promise<{ mime: string; datos: Buffer; version: string }> {
    const f = Number.isInteger(id) && id > 0 ? await this.prisma.fotoNegocio.findUnique({ where: { id }, select: { mime: true, datos: true, version: true } }) : null;
    if (!f) throw new NotFoundException(MENSAJES_FOTO.noEncontrada);
    return { mime: f.mime, datos: Buffer.from(f.datos), version: f.version };
  }

  private async exigir(id: number): Promise<void> {
    const f = Number.isInteger(id) && id > 0 ? await this.prisma.fotoNegocio.findUnique({ where: { id }, select: { id: true } }) : null;
    if (!f) throw new NotFoundException(MENSAJES_FOTO.noEncontrada);
  }
}

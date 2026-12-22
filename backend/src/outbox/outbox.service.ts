import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { EnvioExterno, Prisma } from '@prisma/client';
import {
  CONFIG_AUTOMATIZACION_POR_DEFECTO,
  esperaTrasFallo,
  ESTADOS_ENVIO,
  TIPOS_ENVIO,
  creditosEstimados,
  CREDITOS_PLAN_GRATIS,
  UMBRAL_ALERTA_CREDITOS,
  type ConfiguracionAutomatizacion,
  type EnvioApi,
  type ListaEnviosApi,
  type ResultadoPruebaApi,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Reloj } from '../comun/reloj';
import { ClienteMake } from './cliente-make';
import { procesarAnalisis } from '../cierres/analisis';
import { horaLaPazIso, NEGOCIO } from './eventos';

/** Espacio del candado de la tarea de envío (M8). En uso: 3 a 7. */
export const CANDADO_OUTBOX = 8;
const LOTE = 25;
/** Mientras se envía, el envío queda "reservado" este tiempo para que otra ejecución no lo tome. */
const RESERVA_MIN = 15;

export const MENSAJES_OUTBOX = {
  noEncontrado: 'Envío no encontrado',
  noReintentable: 'Solo se reintentan envíos fallidos o pendientes',
  sinConfigurar: 'Automatización sin configurar: falta MAKE_WEBHOOK_URL en backend/.env',
} as const;

function configMake(): { url: string; secreto: string } | null {
  const url = process.env.MAKE_WEBHOOK_URL?.trim() ?? '';
  if (!url) return null;
  return { url, secreto: process.env.MAKE_WEBHOOK_SECRET?.trim() ?? '' };
}

/** Outbox (E7): envía los eventos guardados con reintentos crecientes; una falla nunca toca la caja. */
@Injectable()
export class OutboxService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reloj: Reloj,
    private readonly make: ClienteMake,
  ) {}

  /** Tarea /api/tareas/outbox: idempotente y segura con ejecuciones simultáneas. */
  async procesar(): Promise<{ enviados: number; fallidos: number; reintentar: number; configurado: boolean }> {
    const cfg = configMake();
    if (!cfg) return { enviados: 0, fallidos: 0, reintentar: 0, configurado: false };
    const ahora = this.reloj.ahora();
    // Reserva corta con candado: dos ejecuciones a la vez no toman el mismo envío.
    const lote = await this.prisma.$transaction(async (tx) => {
      const [{ ok }] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_xact_lock(${CANDADO_OUTBOX}::int, 1) AS ok`;
      if (!ok) return [] as EnvioExterno[];
      const pendientes = await tx.envioExterno.findMany({
        where: { estado: 'PENDIENTE', siguienteIntento: { lte: ahora } },
        orderBy: { id: 'asc' },
        take: LOTE,
      });
      if (pendientes.length > 0) {
        await tx.envioExterno.updateMany({
          where: { id: { in: pendientes.map((p) => p.id) } },
          data: { siguienteIntento: new Date(ahora.getTime() + RESERVA_MIN * 60_000) },
        });
      }
      return pendientes;
    });
    const r = { enviados: 0, fallidos: 0, reintentar: 0, configurado: true };
    for (const e of lote) {
      const resultado = await this.enviarUno(e, cfg);
      r[resultado]++;
    }
    return r;
  }

  private async enviarUno(e: EnvioExterno, cfg: { url: string; secreto: string }): Promise<'enviados' | 'fallidos' | 'reintentar'> {
    const conAnalisis = e.tipo === 'CIERRE_DIA' || e.tipo === 'RESUMEN_PARCIAL';
    const directa = conAnalisis && process.env.MAKE_ANALISIS_MODO?.trim() !== 'CALLBACK';
    // SPEC-014 §5 (C2): en RESPUESTA_DIRECTA Make devuelve el análisis; se espera hasta 150 s.
    const res = await this.make.enviar(cfg.url, cfg.secreto, e.claveIdempotencia, e.payload, directa ? 150_000 : undefined);
    const ahora = this.reloj.ahora();
    const intentos = e.intentos + 1;
    // SPEC-013 §4.1: solo cuenta como ENVIADO si Make confirma que lo procesó. Un 200 "Accepted" significa
    // que el escenario lo frenó (secreto, apagado o en cola) y se reintenta. En RESPUESTA_DIRECTA de un
    // cierre, la confirmación es el análisis (cualquier cuerpo que no sea "Accepted").
    const cuerpo = (res.cuerpo ?? '').trim();
    const confirmado = res.ok && (directa ? cuerpo !== '' && cuerpo.toLowerCase() !== 'accepted' : cuerpo.toLowerCase() === 'ok');
    if (res.ok && !confirmado) {
      res.error = `Make respondió ${res.status} "${cuerpo.slice(0, 40) || '(vacío)'}" sin confirmar: el escenario no lo procesó`;
    }
    if (confirmado) {
      await this.prisma.envioExterno.update({ where: { id: e.id }, data: { estado: 'ENVIADO', intentos, enviadoEn: ahora, codigoRespuesta: res.status, ultimoError: null } });
      const analisisId = (e.payload as { analisisId?: unknown } | null)?.analisisId;
      if (directa && typeof analisisId === 'number' && analisisId > 0) {
        // Si no llega un análisis válido, queda NO_RECIBIDO y el admin puede reintentar (§5).
        await procesarAnalisis(this.prisma, analisisId, res.cuerpo ?? '', ahora);
      }
      return 'enviados';
    }
    const espera = esperaTrasFallo(intentos);
    await this.prisma.envioExterno.update({
      where: { id: e.id },
      data: {
        intentos,
        codigoRespuesta: res.status,
        ultimoError: res.error,
        ...(espera === null ? { estado: 'FALLIDO' as const } : { siguienteIntento: new Date(ahora.getTime() + espera * 60_000) }),
      },
    });
    return espera === null ? 'fallidos' : 'reintentar';
  }

  // ─── Admin ───

  async listar(f: { tipo?: unknown; estado?: unknown; desde?: unknown; hasta?: unknown }): Promise<ListaEnviosApi> {
    const where: Prisma.EnvioExternoWhereInput = {};
    if (typeof f.tipo === 'string' && (TIPOS_ENVIO as readonly string[]).includes(f.tipo)) where.tipo = f.tipo as (typeof TIPOS_ENVIO)[number];
    if (typeof f.estado === 'string' && (ESTADOS_ENVIO as readonly string[]).includes(f.estado)) where.estado = f.estado as (typeof ESTADOS_ENVIO)[number];
    const rango: Prisma.DateTimeFilter = {};
    if (typeof f.desde === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f.desde)) rango.gte = new Date(`${f.desde}T04:00:00.000Z`);
    if (typeof f.hasta === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f.hasta)) rango.lt = new Date(new Date(`${f.hasta}T04:00:00.000Z`).getTime() + 86_400_000);
    if (rango.gte || rango.lt) where.creadoEn = rango;

    const ahora = this.reloj.ahora();
    const inicioMes = new Date(`${horaLaPazIso(ahora).slice(0, 7)}-01T04:00:00.000Z`);
    const [envios, delMes, fallidos] = await Promise.all([
      this.prisma.envioExterno.findMany({ where, orderBy: { id: 'desc' }, take: 200 }),
      this.prisma.envioExterno.findMany({ where: { estado: 'ENVIADO', enviadoEn: { gte: inicioMes } }, select: { tipo: true, subtipo: true } }),
      this.prisma.envioExterno.count({ where: { estado: 'FALLIDO' } }),
    ]);
    // SPEC-014 C9: estimación de créditos de Make del mes y alerta al 80 % del plan gratuito.
    const creditosEstimadosMes = delMes.reduce((s, x) => s + creditosEstimados(x.tipo, x.subtipo), 0);
    return {
      envios: envios.map(aApi),
      configurado: configMake() !== null,
      enviadosEsteMes: delMes.length,
      fallidos,
      creditosEstimadosMes,
      alertaCreditos: creditosEstimadosMes >= CREDITOS_PLAN_GRATIS * UMBRAL_ALERTA_CREDITOS,
    };
  }

  /** "Reintentar ahora": vuelve a PENDIENTE sin perder intentos ni el último error. */
  async reintentar(id: number): Promise<EnvioApi> {
    const e = Number.isInteger(id) && id > 0 ? await this.prisma.envioExterno.findUnique({ where: { id } }) : null;
    if (!e) throw new NotFoundException(MENSAJES_OUTBOX.noEncontrado);
    if (e.estado === 'ENVIADO') throw new ConflictException(MENSAJES_OUTBOX.noReintentable);
    // Un FALLIDO vuelve con un reintento más disponible (queda en el último escalón de espera).
    const intentos = e.estado === 'FALLIDO' ? Math.min(e.intentos, 6) : e.intentos;
    return aApi(await this.prisma.envioExterno.update({ where: { id }, data: { estado: 'PENDIENTE', intentos, siguienteIntento: this.reloj.ahora() } }));
  }

  /** "Probar conexión": guarda un PRUEBA y lo envía al momento. */
  async prueba(): Promise<ResultadoPruebaApi> {
    const cfg = configMake();
    if (!cfg) return { ok: false, codigoRespuesta: null, mensaje: MENSAJES_OUTBOX.sinConfigurar };
    const ahora = this.reloj.ahora();
    const clave = `prueba-${randomUUID()}`;
    const e = await this.prisma.envioExterno.create({
      data: { tipo: 'PRUEBA', claveIdempotencia: clave, payload: { tipo: 'PRUEBA', idEvento: randomUUID(), claveIdempotencia: clave, generadoEn: horaLaPazIso(ahora), negocio: NEGOCIO }, siguienteIntento: ahora, creadoEn: ahora },
    });
    const resultado = await this.enviarUno(e, cfg);
    const final = await this.prisma.envioExterno.findUnique({ where: { id: e.id } });
    return resultado === 'enviados'
      ? { ok: true, codigoRespuesta: final?.codigoRespuesta ?? null, mensaje: `Make respondió ${final?.codigoRespuesta ?? 'OK'}: conexión correcta` }
      : { ok: false, codigoRespuesta: final?.codigoRespuesta ?? null, mensaje: final?.ultimoError ?? 'No se pudo conectar con Make' };
  }

  async configuracion(): Promise<ConfiguracionAutomatizacion> {
    const c = await this.prisma.configuracionAutomatizacion.findUnique({ where: { id: 1 } });
    if (!c) return CONFIG_AUTOMATIZACION_POR_DEFECTO;
    const { id: _id, ...resto } = c;
    return resto;
  }

  async guardarConfiguracion(d: ConfiguracionAutomatizacion): Promise<ConfiguracionAutomatizacion> {
    const existe = await this.prisma.configuracionAutomatizacion.findUnique({ where: { id: 1 }, select: { id: true } });
    if (existe) await this.prisma.configuracionAutomatizacion.update({ where: { id: 1 }, data: d });
    else await this.prisma.configuracionAutomatizacion.create({ data: { id: 1, ...d } });
    return this.configuracion();
  }
}

function aApi(e: EnvioExterno): EnvioApi {
  return {
    id: e.id,
    tipo: e.tipo,
    subtipo: e.subtipo,
    claveIdempotencia: e.claveIdempotencia,
    estado: e.estado,
    intentos: e.intentos,
    siguienteIntento: e.siguienteIntento.toISOString(),
    ultimoError: e.ultimoError,
    codigoRespuesta: e.codigoRespuesta,
    creadoEn: e.creadoEn.toISOString(),
    enviadoEn: e.enviadoEn?.toISOString() ?? null,
    payload: e.payload,
  };
}

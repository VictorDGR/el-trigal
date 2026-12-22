import { ConflictException, HttpException, HttpStatus, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import {
  CONFIG_AUTOMATIZACION_POR_DEFECTO,
  fechaNegocio,
  formatearHora,
  instanteLaPaz,
  sumarDias,
  type CierreApi,
  type FilaCierreApi,
  type ResumenParcialApi,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Reloj } from '../comun/reloj';
import { eventoAuditoria, registrarEvento } from '../outbox/eventos';
import { aAnalisisApi, procesarAnalisis } from './analisis';
import { calcularConsolidado } from './consolidado';

/** Espacio del candado por fecha de cierre (en uso: 3 a 8). */
export const CANDADO_CIERRE = 9;
const MAX_REINTENTOS_ANALISIS = 3;
type Tx = Prisma.TransactionClient;
const aFechaBd = (f: string) => new Date(`${f}T00:00:00.000Z`);
const deFechaBd = (d: Date) => d.toISOString().slice(0, 10);
const fechaTexto = (f: string) => f.split('-').reverse().join('/');

/** SPEC-016: { urlCallback } solo en modo CALLBACK y con URL_FRONTEND configurada (la nube). */
function urlCallback(ruta: string | null): { urlCallback: string } | null {
  const base = (process.env.URL_FRONTEND?.trim() ?? '').replace(/\/+$/, '');
  if (!ruta || !base || process.env.MAKE_ANALISIS_MODO?.trim() !== 'CALLBACK') return null;
  return { urlCallback: `${base}${ruta}` };
}

export const MENSAJES_CIERRE = {
  yaCerrado: 'Ese día ya fue cerrado',
  noEncontrado: 'No hay un cierre para esa fecha',
  noVigente: 'El día no está cerrado',
  diaCerradoParcial: 'El día ya fue cerrado',
  maxReintentos: `Ya se reintentó el análisis ${MAX_REINTENTOS_ANALISIS} veces`,
  analisisOk: 'El análisis ya fue recibido y validado',
  fechaFutura: 'No se puede cerrar un día que todavía no llega',
} as const;

const INCLUIR_CIERRE = {
  analisis: true,
  envioExterno: { select: { estado: true, ultimoError: true } },
  creadoPor: { select: { nombre: true } },
} as const;
type CierreBd = Prisma.CierreDiaGetPayload<{ include: typeof INCLUIR_CIERRE }>;

/** Cierre de día, análisis de la IA y resumen parcial (SPEC-014; disparadores de SPEC-013 §5). */
@Injectable()
export class CierresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reloj: Reloj,
  ) {}

  // ─── Cerrar ───

  /**
   * §3: en una transacción calcula el consolidado, crea el cierre (versión N, VIGENTE), el análisis PENDIENTE
   * y el envío CIERRE_DIA (E7). Con turnos abiertos: 409, salvo `forzar`.
   */
  async cerrar(fecha: string, o: { forzar: boolean; personaId: number | null }): Promise<CierreApi> {
    const ahora = this.reloj.ahora();
    if (fecha > fechaNegocio(ahora)) throw new ConflictException(MENSAJES_CIERRE.fechaFutura);
    try {
      const id = await this.prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CANDADO_CIERRE}::int, ${Number(fecha.replace(/-/g, ''))}::int)`;
          if (await tx.cierreDia.findFirst({ where: { fecha: aFechaBd(fecha), estado: 'VIGENTE' }, select: { id: true } })) throw new ConflictException(MENSAJES_CIERRE.yaCerrado);
          const abiertos = await this.turnosAbiertos(tx, fecha);
          if (abiertos.length > 0 && !o.forzar) throw new ConflictException(`Hay turnos abiertos: ${abiertos.join(', ')}. ¿Cerrar igual?`);
          const anterior = await tx.cierreDia.findFirst({ where: { fecha: aFechaBd(fecha) }, orderBy: { version: 'desc' }, select: { version: true } });
          const version = (anterior?.version ?? 0) + 1;
          const forzado = abiertos.length > 0;
          const consolidado = await calcularConsolidado(tx, fecha, { version, tipo: 'CIERRE', forzado, ahora });
          const cierre = await tx.cierreDia.create({
            data: { fecha: aFechaBd(fecha), version, forzado, consolidado: consolidado as unknown as Prisma.InputJsonValue, creadoPorId: o.personaId, creadoEn: ahora },
            select: { id: true },
          });
          const analisis = await tx.analisisIA.create({ data: { cierreDiaId: cierre.id, creadoEn: ahora }, select: { id: true } });
          const envioId = await registrarEvento(tx, {
            tipo: 'CIERRE_DIA',
            clave: `cierre-${fecha}-v${version}`,
            datos: this.datosEnvio(consolidado, analisis.id, true, version),
            ahora,
          });
          await tx.cierreDia.update({ where: { id: cierre.id }, data: { envioExternoId: envioId } });
          if (forzado) await eventoAuditoria(tx, 'CIERRE_FORZADO', o.personaId ? { usuarioId: o.personaId } : { texto: 'Cierre automático' }, { fecha, turnosAbiertos: abiertos.length }, ahora);
          return cierre.id;
        },
        { timeout: 30_000 },
      );
      return this.obtenerPorId(id);
    } catch (e) {
      // Dos cierres a la vez: lo frena el índice único parcial (un solo VIGENTE por fecha).
      if (typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002') throw new ConflictException(MENSAJES_CIERRE.yaCerrado);
      throw e;
    }
  }

  /** §9: reabrir (solo admin, motivo obligatorio). El cierre queda REABIERTO; el motivo nunca viaja (E6). */
  async reabrir(fecha: string, motivo: string, adminId: number): Promise<CierreApi> {
    const ahora = this.reloj.ahora();
    const id = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CANDADO_CIERRE}::int, ${Number(fecha.replace(/-/g, ''))}::int)`;
      const c = await tx.cierreDia.findFirst({ where: { fecha: aFechaBd(fecha), estado: 'VIGENTE' } });
      if (!c) throw new ConflictException(MENSAJES_CIERRE.noVigente);
      await tx.cierreDia.update({ where: { id: c.id }, data: { estado: 'REABIERTO', reabiertoEn: ahora, reabiertoPorId: adminId, motivoReapertura: motivo } });
      await eventoAuditoria(tx, 'DIA_REABIERTO', { usuarioId: adminId }, { fecha, version: c.version }, ahora);
      return c.id;
    });
    return this.obtenerPorId(id);
  }

  /** §5: "Reintentar análisis" sin duplicar el correo (máximo 3). */
  async reintentarAnalisis(fecha: string): Promise<CierreApi> {
    const ahora = this.reloj.ahora();
    const id = await this.prisma.$transaction(async (tx) => {
      const c = await tx.cierreDia.findFirst({ where: { fecha: aFechaBd(fecha), estado: 'VIGENTE' }, include: { analisis: true } });
      if (!c || !c.analisis) throw new NotFoundException(MENSAJES_CIERRE.noEncontrado);
      if (c.analisis.estado === 'VALIDADO') throw new ConflictException(MENSAJES_CIERRE.analisisOk);
      if (c.analisis.reintentos >= MAX_REINTENTOS_ANALISIS) throw new ConflictException(MENSAJES_CIERRE.maxReintentos);
      const k = c.analisis.reintentos + 1;
      await tx.analisisIA.update({ where: { id: c.analisis.id }, data: { reintentos: k, estado: 'PENDIENTE' } });
      await registrarEvento(tx, {
        tipo: 'CIERRE_DIA',
        clave: `cierre-${fecha}-v${c.version}-analisis-${k}`,
        datos: this.datosEnvio(c.consolidado as never, c.analisis.id, false, c.version),
        ahora,
      });
      return c.id;
    });
    return this.obtenerPorId(id);
  }

  // ─── Resumen parcial (SPEC-013 §5.1) ───

  async resumenParcial(adminId: number): Promise<ResumenParcialApi> {
    const ahora = this.reloj.ahora();
    const fecha = fechaNegocio(ahora);
    const hasta = formatearHora(ahora);
    const cfg = (await this.prisma.configuracionAutomatizacion.findUnique({ where: { id: 1 } })) ?? CONFIG_AUTOMATIZACION_POR_DEFECTO;
    const id = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CANDADO_CIERRE}::int, ${Number(fecha.replace(/-/g, ''))}::int)`;
        if (await tx.cierreDia.findFirst({ where: { fecha: aFechaBd(fecha), estado: 'VIGENTE' }, select: { id: true } })) throw new ConflictException(MENSAJES_CIERRE.diaCerradoParcial);
        const hoy = await tx.resumenParcial.findMany({ where: { fecha: aFechaBd(fecha) }, orderBy: { creadoEn: 'desc' }, select: { creadoEn: true } });
        if (hoy.length >= cfg.maxResumenesParcialesPorDia) {
          throw new HttpException(`Ya enviaste los ${cfg.maxResumenesParcialesPorDia} resúmenes parciales de hoy`, HttpStatus.TOO_MANY_REQUESTS);
        }
        const ultimo = hoy[0]?.creadoEn;
        if (ultimo && ahora.getTime() - ultimo.getTime() < cfg.minutosEntreResumenes * 60_000) {
          const proximo = new Date(ultimo.getTime() + cfg.minutosEntreResumenes * 60_000);
          throw new HttpException(`Ya enviaste un resumen a las ${formatearHora(ultimo)}. Podrás enviar otro a las ${formatearHora(proximo)}.`, HttpStatus.TOO_MANY_REQUESTS);
        }
        const consolidado = await calcularConsolidado(tx, fecha, { version: 0, tipo: 'PARCIAL', hasta, forzado: false, ahora });
        const envioId = await registrarEvento(tx, {
          tipo: 'RESUMEN_PARCIAL',
          clave: `parcial-${fecha}-${hasta.replace(':', '')}`,
          datos: { ...this.datosEnvio(consolidado, 0, true, 0) },
          ahora,
        });
        const r = await tx.resumenParcial.create({
          data: { fecha: aFechaBd(fecha), hasta, payload: consolidado as unknown as Prisma.InputJsonValue, creadoPorId: adminId, creadoEn: ahora, envioExternoId: envioId },
          select: { id: true },
        });
        const a = await tx.analisisIA.create({ data: { resumenParcialId: r.id, creadoEn: ahora }, select: { id: true } });
        // El envío necesita el id del análisis para recibir la respuesta.
        const envio = await tx.envioExterno.findUnique({ where: { id: envioId }, select: { payload: true } });
        await tx.envioExterno.update({ where: { id: envioId }, data: { payload: { ...(envio!.payload as object), analisisId: a.id, ...(urlCallback(`/api/resumenes/${r.id}/analisis`) ?? {}) } } });
        return r.id;
      },
      { timeout: 30_000 },
    );
    return (await this.resumenesDe(fecha)).find((r) => r.id === id)!;
  }

  async resumenesDe(fecha: string): Promise<ResumenParcialApi[]> {
    const filas = await this.prisma.resumenParcial.findMany({
      where: { fecha: aFechaBd(fecha) },
      include: { analisis: true, envioExterno: { select: { estado: true, ultimoError: true } } },
      orderBy: { creadoEn: 'asc' },
    });
    return filas.map((r) => ({
      id: r.id,
      fecha,
      hasta: r.hasta,
      creadoEn: r.creadoEn.toISOString(),
      envio: { estado: r.envioExterno.estado, ultimoError: r.envioExterno.ultimoError },
      analisis: aAnalisisApi(r.analisis),
      cifras: ((r.payload as { cifras?: Record<string, string> }).cifras ?? {}) as Record<string, string>,
    }));
  }

  // ─── Cierre automático (tarea, SPEC-013 §5) ───

  /**
   * Idempotente. Cierra hoy a la hora configurada si todos los turnos están cerrados; a la hora del cierre forzado,
   * aunque haya turnos abiertos. Si la PC estuvo apagada, cierra el día anterior pendiente al arrancar.
   * Un día reabierto no se vuelve a cerrar solo (lo cierra el admin). Un día sin movimiento no se cierra (ahorra créditos).
   */
  async cierreAutomatico(): Promise<{ cerrados: string[]; pendientes: string[] }> {
    const ahora = this.reloj.ahora();
    const cfg = (await this.prisma.configuracionAutomatizacion.findUnique({ where: { id: 1 } })) ?? CONFIG_AUTOMATIZACION_POR_DEFECTO;
    const r = { cerrados: [] as string[], pendientes: [] as string[] };
    if (!cfg.cierreAutomaticoActivo) return r;
    const hoy = fechaNegocio(ahora);
    const hora = formatearHora(ahora);
    const candidatos: { fecha: string; forzar: boolean }[] = [{ fecha: sumarDias(hoy, -1), forzar: true }];
    if (hora >= cfg.horaCierre) candidatos.push({ fecha: hoy, forzar: hora >= cfg.horaCierreForzado });
    for (const c of candidatos) {
      if (await this.prisma.cierreDia.findFirst({ where: { fecha: aFechaBd(c.fecha) }, select: { id: true } })) continue;
      if (!(await this.tuvoMovimiento(c.fecha))) continue;
      const abiertos = await this.turnosAbiertos(this.prisma, c.fecha);
      if (abiertos.length > 0 && !c.forzar) {
        r.pendientes.push(`${c.fecha}: turno abierto de ${abiertos.join(', ')}`);
        continue;
      }
      try {
        await this.cerrar(c.fecha, { forzar: c.forzar, personaId: null });
        r.cerrados.push(c.fecha);
      } catch (e) {
        if (!(e instanceof ConflictException)) throw e;
      }
    }
    return r;
  }

  /** Lo que el panel muestra sobre el cierre pendiente (SPEC-013 §5: "Cierre pendiente: turno abierto de …"). */
  async estadoHoy(): Promise<{ fecha: string; cerrado: boolean; turnosAbiertos: string[]; horaCierre: string; cierreAutomaticoActivo: boolean }> {
    const fecha = fechaNegocio(this.reloj.ahora());
    const cfg = (await this.prisma.configuracionAutomatizacion.findUnique({ where: { id: 1 } })) ?? CONFIG_AUTOMATIZACION_POR_DEFECTO;
    const cerrado = !!(await this.prisma.cierreDia.findFirst({ where: { fecha: aFechaBd(fecha), estado: 'VIGENTE' }, select: { id: true } }));
    return { fecha, cerrado, turnosAbiertos: await this.turnosAbiertos(this.prisma, fecha), horaCierre: cfg.horaCierre, cierreAutomaticoActivo: cfg.cierreAutomaticoActivo };
  }

  // ─── Callback (CALLBACK, SPEC-016) ───

  async callbackCierre(fecha: string, secreto: string | undefined, cuerpo: unknown) {
    this.exigirSecretoCallback(secreto);
    const c = await this.prisma.cierreDia.findFirst({ where: { fecha: aFechaBd(fecha), estado: 'VIGENTE' }, include: { analisis: true } });
    if (!c?.analisis) throw new NotFoundException(MENSAJES_CIERRE.noEncontrado);
    return { estado: await procesarAnalisis(this.prisma, c.analisis.id, cuerpo, this.reloj.ahora()) };
  }

  async callbackResumen(id: number, secreto: string | undefined, cuerpo: unknown) {
    this.exigirSecretoCallback(secreto);
    const a = Number.isInteger(id) && id > 0 ? await this.prisma.analisisIA.findUnique({ where: { resumenParcialId: id } }) : null;
    if (!a) throw new NotFoundException('Resumen no encontrado');
    return { estado: await procesarAnalisis(this.prisma, a.id, cuerpo, this.reloj.ahora()) };
  }

  private exigirSecretoCallback(secreto: string | undefined): void {
    const esperado = process.env.MAKE_CALLBACK_SECRET?.trim();
    if (!esperado) throw new ServiceUnavailableException('Callback no configurado');
    const a = Buffer.from(esperado);
    const b = Buffer.from(secreto ?? '');
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new UnauthorizedException('Secreto inválido');
  }

  // ─── Consultas ───

  async listar(): Promise<FilaCierreApi[]> {
    const filas = await this.prisma.cierreDia.findMany({ include: { analisis: { select: { estado: true } } }, orderBy: [{ fecha: 'desc' }, { version: 'desc' }], take: 120 });
    const vistas = new Set<string>();
    const lista: FilaCierreApi[] = [];
    for (const c of filas) {
      const f = deFechaBd(c.fecha);
      if (vistas.has(f)) continue;
      vistas.add(f);
      lista.push({
        fecha: f,
        version: c.version,
        estado: c.estado,
        forzado: c.forzado,
        totalBs: ((c.consolidado as { cifras?: Record<string, string> }).cifras?.total_bs ?? '') as string,
        estadoAnalisis: c.analisis?.estado ?? null,
      });
    }
    return lista.slice(0, 60);
  }

  async detalle(fecha: string): Promise<{ versiones: CierreApi[]; resumenes: ResumenParcialApi[] }> {
    const filas = await this.prisma.cierreDia.findMany({ where: { fecha: aFechaBd(fecha) }, include: INCLUIR_CIERRE, orderBy: { version: 'desc' } });
    return { versiones: filas.map((c) => this.aApi(c)), resumenes: await this.resumenesDe(fecha) };
  }

  async cierreParaPdf(fecha: string, version?: number): Promise<CierreApi> {
    const c = await this.prisma.cierreDia.findFirst({
      where: { fecha: aFechaBd(fecha), ...(version ? { version } : {}) },
      include: INCLUIR_CIERRE,
      orderBy: { version: 'desc' },
    });
    if (!c) throw new NotFoundException(MENSAJES_CIERRE.noEncontrado);
    return this.aApi(c);
  }

  // ─── Internos ───

  /** Lo que viaja a Make: meta, consolidado y cifras planas (E6: sin datos personales). */
  private datosEnvio(consolidado: Record<string, unknown> & { meta?: unknown; cifras?: unknown }, analisisId: number, reenviarCorreo: boolean, version: number): Record<string, unknown> {
    const meta = consolidado.meta as { fecha: string; hasta: string; generadoA: string } | undefined;
    return {
      analisisId,
      reenviarCorreo,
      modoAnalisis: process.env.MAKE_ANALISIS_MODO?.trim() === 'CALLBACK' ? 'CALLBACK' : 'RESPUESTA_DIRECTA',
      // SPEC-016: en CALLBACK, Make devuelve el análisis aquí (el resumen parcial la completa al conocer su id)
      ...(urlCallback(version > 0 && meta ? `/api/cierres/${meta.fecha}/analisis` : null) ?? {}),
      informe: {
        fecha: meta ? fechaTexto(meta.fecha) : '',
        hasta: meta?.hasta ?? '',
        version_texto: version > 1 ? `Versión ${version} (reemplaza a la anterior)` : '',
        generado_en: meta?.generadoA ?? '',
      },
      consolidado: consolidado as unknown as Record<string, string>,
      // El mismo consolidado como texto: es el mensaje del usuario para la IA en Make (sin gastar un módulo en convertirlo).
      consolidadoTexto: JSON.stringify(consolidado),
      cifras: (consolidado.cifras ?? {}) as Record<string, string>,
    };
  }

  private async turnosAbiertos(db: Pick<Tx, 'turno'>, fecha: string): Promise<string[]> {
    const inicio = instanteLaPaz(fecha, '00:00');
    const fin = new Date(inicio.getTime() + 86_400_000);
    const abiertos = await db.turno.findMany({ where: { estado: 'ABIERTO', abiertoEn: { gte: inicio, lt: fin } }, include: { cajero: { select: { nombre: true } } } });
    return abiertos.map((t) => t.cajero.nombre);
  }

  private async tuvoMovimiento(fecha: string): Promise<boolean> {
    const inicio = instanteLaPaz(fecha, '00:00');
    const fin = new Date(inicio.getTime() + 86_400_000);
    const [ventas, carros, turnos] = await Promise.all([
      this.prisma.venta.count({ where: { fechaNegocio: aFechaBd(fecha) } }),
      this.prisma.carro.count({ where: { fechaNegocio: aFechaBd(fecha) } }),
      this.prisma.turno.count({ where: { abiertoEn: { gte: inicio, lt: fin } } }),
    ]);
    return ventas + carros + turnos > 0;
  }

  private async obtenerPorId(id: number): Promise<CierreApi> {
    const c = await this.prisma.cierreDia.findUnique({ where: { id }, include: INCLUIR_CIERRE });
    return this.aApi(c!);
  }

  private aApi(c: CierreBd): CierreApi {
    return {
      id: c.id,
      fecha: deFechaBd(c.fecha),
      version: c.version,
      estado: c.estado,
      forzado: c.forzado,
      creadoEn: c.creadoEn.toISOString(),
      creadoPor: c.creadoPor?.nombre ?? null,
      reabiertoEn: c.reabiertoEn?.toISOString() ?? null,
      motivoReapertura: c.motivoReapertura,
      consolidado: c.consolidado as CierreApi['consolidado'],
      analisis: aAnalisisApi(c.analisis),
      envio: c.envioExterno ? { estado: c.envioExterno.estado, ultimoError: c.envioExterno.ultimoError } : null,
    };
  }
}

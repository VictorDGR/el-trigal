import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { CONFIG_AUTOMATIZACION_POR_DEFECTO, fechaNegocio, formatearBs, formatearHora, type TipoEnvio } from '@el-trigal/shared';

/**
 * Eventos para Make.com (SPEC-013). Se guardan en la MISMA transacción que el hecho (E7).
 * Privacidad (E6): cada constructor arma una lista CERRADA de campos. Nunca datos de clientes ni textos libres (M2).
 */
type Tx = Prisma.TransactionClient;
type Valor = string | number | boolean | null;

export const NEGOCIO = 'El Trigal';

/** "2026-12-22T10:42:05-04:00" (hora de La Paz, UTC−4 todo el año). */
export function horaLaPazIso(instante: Date): string {
  return `${new Date(instante.getTime() - 4 * 3600_000).toISOString().slice(0, 19)}-04:00`;
}

/** Alias estable para la IA y para clientes (E6). */
export const aliasCliente = (id: number) => `Cliente #${id}`;
export const aliasCajero = (id: number) => `Cajero #${id}`;

export async function registrarEvento(
  tx: Tx,
  e: { tipo: TipoEnvio; subtipo?: string; clave: string; datos: Record<string, unknown>; ahora: Date },
): Promise<number> {
  const payload = {
    tipo: e.tipo,
    ...(e.subtipo ? { subtipo: e.subtipo } : {}),
    idEvento: randomUUID(),
    claveIdempotencia: e.clave,
    generadoEn: horaLaPazIso(e.ahora),
    negocio: NEGOCIO,
    ...e.datos,
  };
  const r = await tx.envioExterno.create({
    data: { tipo: e.tipo, subtipo: e.subtipo ?? null, claveIdempotencia: e.clave, payload: payload as Prisma.InputJsonValue, siguienteIntento: e.ahora, creadoEn: e.ahora },
    select: { id: true },
  });
  return r.id;
}

export async function umbralDescuadre(tx: Tx): Promise<number> {
  const c = await tx.configuracionAutomatizacion.findUnique({ where: { id: 1 }, select: { umbralDescuadreCentavos: true } });
  return c?.umbralDescuadreCentavos ?? CONFIG_AUTOMATIZACION_POR_DEFECTO.umbralDescuadreCentavos;
}

async function nombreDe(tx: Tx, usuarioId: number): Promise<string> {
  const u = await tx.usuario.findUnique({ where: { id: usuarioId }, select: { nombre: true } });
  return u?.nombre ?? `Usuario #${usuarioId}`;
}

/** TURNO_CERRADO y, si |diferencia| ≥ umbral, también DESCUADRE (SPEC-013 §3). */
export async function eventosCierreTurno(
  tx: Tx,
  t: {
    turnoId: number;
    cajeroId: number;
    abiertoEn: Date;
    cerradoEn: Date;
    efectivoInicialCentavos: number;
    totalEfectivoCentavos: number;
    totalQrCentavos: number;
    ventas: number;
    efectivoEsperadoCentavos: number;
    efectivoContadoCentavos: number;
    diferenciaCentavos: number;
    tieneObservacion: boolean;
  },
): Promise<void> {
  const datos = {
    turnoId: t.turnoId,
    fecha: fechaNegocio(t.abiertoEn),
    cajero: await nombreDe(tx, t.cajeroId), // nombre real: este evento no va a la IA (E6.3)
    abierto: formatearHora(t.abiertoEn),
    cerrado: formatearHora(t.cerradoEn),
    efectivoInicialCentavos: t.efectivoInicialCentavos,
    ventasEfectivoCentavos: t.totalEfectivoCentavos,
    ventasQrCentavos: t.totalQrCentavos,
    numeroVentas: t.ventas,
    efectivoEsperadoCentavos: t.efectivoEsperadoCentavos,
    efectivoContadoCentavos: t.efectivoContadoCentavos,
    diferenciaCentavos: t.diferenciaCentavos,
    diferenciaBs: formatearBs(t.diferenciaCentavos),
    tieneObservacion: t.tieneObservacion, // M2: el texto se lee en /admin, no viaja
  };
  await registrarEvento(tx, { tipo: 'TURNO_CERRADO', clave: `turno-${t.turnoId}`, datos, ahora: t.cerradoEn });
  const umbral = await umbralDescuadre(tx);
  if (Math.abs(t.diferenciaCentavos) >= umbral) {
    await registrarEvento(tx, {
      tipo: 'DESCUADRE',
      clave: `descuadre-${t.turnoId}`,
      datos: { ...datos, resultado: t.diferenciaCentavos > 0 ? 'sobra' : 'falta', umbralCentavos: umbral, umbralBs: formatearBs(umbral) },
      ahora: t.cerradoEn,
    });
  }
}

export type SubtipoAuditoria =
  | 'CAJERO_CREADO'
  | 'CAJERO_DESACTIVADO'
  | 'CAJERO_PIN_CAMBIADO'
  | 'PRECIO_CAMBIADO'
  | 'VENDAJE_CAMBIADO'
  | 'CLIENTE_VINCULADO'
  | 'ANULACION_APROBADA'
  | 'CIERRE_FORZADO'
  | 'ANALISIS_REQUIERE_REVISION'
  | 'DIA_REABIERTO'
  | 'VENTAS_TRAS_CIERRE';

/** AUDITORIA: quién (nombre real del personal o "Portal del cliente") y el detalle antes → después. */
export async function eventoAuditoria(
  tx: Tx,
  subtipo: SubtipoAuditoria,
  quien: { usuarioId: number } | { texto: string },
  detalle: Record<string, Valor>,
  ahora: Date,
): Promise<void> {
  const hechoPor = 'usuarioId' in quien ? await nombreDe(tx, quien.usuarioId) : quien.texto;
  await registrarEvento(tx, { tipo: 'AUDITORIA', subtipo, clave: `auditoria-${randomUUID()}`, datos: { hechoPor, fechaHora: horaLaPazIso(ahora), detalle }, ahora });
}

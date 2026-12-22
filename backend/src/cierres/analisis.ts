import type { Prisma } from '@prisma/client';
import { leerAnalisis, validarAnalisis, type AnalisisApi, type Discrepancia } from '@el-trigal/shared';
import { eventoAuditoria } from '../outbox/eventos';
import type { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;
type Db = PrismaService;

/**
 * Recibe el análisis de la IA (respuesta directa o callback) y lo valida (SPEC-014 §7, E5):
 * formato → claves → números contra `cifras`. Resultado: VALIDADO, REQUIERE_REVISION (+ AUDITORIA con correo) o NO_RECIBIDO.
 */
export async function procesarAnalisis(db: Db, analisisId: number, entrada: unknown, ahora: Date): Promise<AnalisisApi['estado']> {
  return db.$transaction(async (tx) => {
    const a = await tx.analisisIA.findUnique({ where: { id: analisisId } });
    if (!a) return 'NO_RECIBIDO';
    const cifras = await cifrasDe(tx, a);
    const analisis = leerAnalisis(entrada);
    if (!analisis) {
      // Formato inválido o sin análisis: no pisa un análisis ya recibido.
      if (a.estado === 'PENDIENTE' || a.estado === 'NO_RECIBIDO') await tx.analisisIA.update({ where: { id: a.id }, data: { estado: 'NO_RECIBIDO' } });
      return a.estado === 'PENDIENTE' ? 'NO_RECIBIDO' : a.estado;
    }
    const discrepancias: Discrepancia[] = validarAnalisis(analisis, cifras);
    const estado = discrepancias.length === 0 ? 'VALIDADO' : 'REQUIERE_REVISION';
    await tx.analisisIA.update({ where: { id: a.id }, data: { estado, contenido: analisis, discrepancias: discrepancias as unknown as Prisma.InputJsonValue, recibidoEn: ahora } });
    if (estado === 'REQUIERE_REVISION') {
      const referencia = await referenciaDe(tx, a);
      await eventoAuditoria(tx, 'ANALISIS_REQUIERE_REVISION', { texto: 'Sistema (validación del análisis)' }, { ...referencia, discrepancias: discrepancias.length }, ahora);
    }
    return estado;
  });
}

async function cifrasDe(tx: Tx, a: { cierreDiaId: number | null; resumenParcialId: number | null }): Promise<Record<string, string>> {
  if (a.cierreDiaId) {
    const c = await tx.cierreDia.findUnique({ where: { id: a.cierreDiaId }, select: { consolidado: true } });
    return ((c?.consolidado as { cifras?: Record<string, string> } | null)?.cifras ?? {}) as Record<string, string>;
  }
  if (a.resumenParcialId) {
    const r = await tx.resumenParcial.findUnique({ where: { id: a.resumenParcialId }, select: { payload: true } });
    return ((r?.payload as { cifras?: Record<string, string> } | null)?.cifras ?? {}) as Record<string, string>;
  }
  return {};
}

async function referenciaDe(tx: Tx, a: { cierreDiaId: number | null; resumenParcialId: number | null }): Promise<Record<string, string | number>> {
  if (a.cierreDiaId) {
    const c = await tx.cierreDia.findUnique({ where: { id: a.cierreDiaId }, select: { fecha: true, version: true } });
    return { fecha: c ? c.fecha.toISOString().slice(0, 10) : '', version: c?.version ?? 0 };
  }
  const r = await tx.resumenParcial.findUnique({ where: { id: a.resumenParcialId! }, select: { fecha: true, hasta: true } });
  return { fecha: r ? r.fecha.toISOString().slice(0, 10) : '', resumenParcialHasta: r?.hasta ?? '' };
}

export function aAnalisisApi(a: { estado: AnalisisApi['estado']; contenido: unknown; discrepancias: unknown; reintentos: number; recibidoEn: Date | null } | null): AnalisisApi | null {
  if (!a) return null;
  return {
    estado: a.estado,
    contenido: (a.contenido as AnalisisApi['contenido']) ?? null,
    discrepancias: (a.discrepancias as Discrepancia[] | null) ?? [],
    reintentos: a.reintentos,
    recibidoEn: a.recibidoEn?.toISOString() ?? null,
  };
}

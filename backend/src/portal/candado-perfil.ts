import type { Prisma } from '@prisma/client';

/**
 * Espacio del candado de PostgreSQL por perfil del portal (SPEC-009 §3).
 * En uso: 3 = turno por cajero, 4 = carros por fecha, 5 = anulación por venta.
 */
export const CANDADO_PERFIL = 6;

export async function bloquearPerfil(tx: Prisma.TransactionClient, perfilId: number): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CANDADO_PERFIL}::int, ${perfilId}::int)`;
}

/** Error de Prisma por valor único repetido (p. ej. dos cuentas para el mismo Cliente). */
export function esUnicoRepetido(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'P2002';
}

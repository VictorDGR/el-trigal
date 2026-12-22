import { exigirDiaAbierto } from '../cierres/dia-cerrado';
import { eventosCierreTurno } from '../outbox/eventos';
import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma, Turno } from '@prisma/client';
import {
  calcularDiferencia,
  calcularResumenTurno,
  inicioDelDiaNegocio,
  inicioDelDiaSiguienteNegocio,
  fechaNegocio,
  type FiltroTurnos,
  type ResultadoCierre,
  type ResumenTurno,
  type TurnoAdminApi,
  type TurnoApi,
} from '@el-trigal/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Reloj } from '../comun/reloj';

export const MENSAJES_TURNO = {
  yaAbierto: 'Ya tienes un turno abierto',
  sinTurno: 'No tienes un turno abierto',
} as const;

/** Espacio de nombres del candado de PostgreSQL para turnos (pg_advisory_xact_lock(espacio, cajeroId)). */
const CANDADO_TURNOS = 3;

type Tx = Prisma.TransactionClient;

export function aTurnoApi(t: Turno): TurnoApi {
  return {
    id: t.id,
    cajeroId: t.cajeroId,
    estado: t.estado,
    abiertoEn: t.abiertoEn.toISOString(),
    efectivoInicialCentavos: t.efectivoInicialCentavos,
    cerradoEn: t.cerradoEn ? t.cerradoEn.toISOString() : null,
    efectivoEsperadoCentavos: t.efectivoEsperadoCentavos,
    efectivoContadoCentavos: t.efectivoContadoCentavos,
    diferenciaCentavos: t.diferenciaCentavos,
    observacionCierre: t.observacionCierre,
  };
}

@Injectable()
export class TurnosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reloj: Reloj,
  ) {}

  /** Turno ABIERTO del cajero o null. */
  async actual(cajeroId: number, tx: Tx = this.prisma): Promise<Turno | null> {
    return tx.turno.findFirst({ where: { cajeroId, estado: 'ABIERTO' }, orderBy: { abiertoEn: 'desc' } });
  }

  /**
   * Exige turno abierto: 409 "No tienes un turno abierto" si no hay.
   * SPEC-004 lo usa al registrar ventas (no se vende sin turno). Acepta la transacción de la venta.
   */
  async exigirTurnoAbierto(cajeroId: number, tx: Tx = this.prisma): Promise<Turno> {
    const turno = await this.actual(cajeroId, tx);
    if (!turno) throw new ConflictException(MENSAJES_TURNO.sinTurno);
    return turno;
  }

  async abrir(cajeroId: number, efectivoInicialCentavos: number): Promise<TurnoApi> {
    return this.prisma.$transaction(async (tx) => {
      await this.bloquearCajero(tx, cajeroId);
      if (await this.actual(cajeroId, tx)) throw new ConflictException(MENSAJES_TURNO.yaAbierto);
      await exigirDiaAbierto(tx, fechaNegocio(this.reloj.ahora())); // SPEC-014 §3 (cerrar un turno sí se puede, C4)
      const turno = await tx.turno.create({
        data: { cajeroId, efectivoInicialCentavos, abiertoEn: this.reloj.ahora() },
      });
      return aTurnoApi(turno);
    });
  }

  async resumen(cajeroId: number, tx: Tx = this.prisma): Promise<ResumenTurno & { turno: TurnoApi }> {
    const turno = await this.exigirTurnoAbierto(cajeroId, tx);
    return { turno: aTurnoApi(turno), ...(await this.calcularResumen(turno, tx)) };
  }

  async cerrar(cajeroId: number, efectivoContadoCentavos: number, observacion?: string): Promise<ResultadoCierre> {
    return this.prisma.$transaction(async (tx) => {
      await this.bloquearCajero(tx, cajeroId);
      const turno = await this.exigirTurnoAbierto(cajeroId, tx);
      const resumen = await this.calcularResumen(turno, tx);
      const diferenciaCentavos = calcularDiferencia(efectivoContadoCentavos, resumen.efectivoEsperadoCentavos);
      const cerrado = await tx.turno.update({
        where: { id: turno.id },
        data: {
          estado: 'CERRADO',
          cerradoEn: this.reloj.ahora(),
          efectivoEsperadoCentavos: resumen.efectivoEsperadoCentavos,
          efectivoContadoCentavos,
          diferenciaCentavos,
          observacionCierre: observacion ?? null,
        },
      });
      // SPEC-013: TURNO_CERRADO (y DESCUADRE si corresponde) en la misma transacción (E7).
      await eventosCierreTurno(tx, {
        turnoId: cerrado.id,
        cajeroId,
        abiertoEn: cerrado.abiertoEn,
        cerradoEn: cerrado.cerradoEn!,
        efectivoInicialCentavos: cerrado.efectivoInicialCentavos,
        totalEfectivoCentavos: resumen.totalEfectivoCentavos,
        totalQrCentavos: resumen.totalQrCentavos,
        ventas: resumen.ventas,
        efectivoEsperadoCentavos: resumen.efectivoEsperadoCentavos,
        efectivoContadoCentavos,
        diferenciaCentavos,
        tieneObservacion: !!observacion,
      });
      return { turno: aTurnoApi(cerrado), ...resumen, efectivoContadoCentavos, diferenciaCentavos };
    });
  }

  async listar(filtro: FiltroTurnos): Promise<TurnoAdminApi[]> {
    const abiertoEn: Prisma.DateTimeFilter = {};
    if (filtro.desde) abiertoEn.gte = inicioDelDiaNegocio(filtro.desde);
    if (filtro.hasta) abiertoEn.lt = inicioDelDiaSiguienteNegocio(filtro.hasta);

    const turnos = await this.prisma.turno.findMany({
      where: {
        ...(filtro.cajeroId !== undefined && { cajeroId: filtro.cajeroId }),
        ...((filtro.desde || filtro.hasta) && { abiertoEn }),
      },
      include: { cajero: { select: { nombre: true } } },
      orderBy: [{ abiertoEn: 'desc' }, { id: 'desc' }],
    });
    return turnos.map((t) => ({ ...aTurnoApi(t), cajeroNombre: t.cajero.nombre }));
  }

  private async calcularResumen(turno: Turno, tx: Tx): Promise<ResumenTurno> {
    const ventas = await tx.venta.findMany({
      where: { turnoId: turno.id },
      select: { metodoPago: true, estado: true, totalCentavos: true },
    });
    return calcularResumenTurno(turno.efectivoInicialCentavos, ventas);
  }

  /**
   * Candado por cajero dentro de la transacción: evita dos turnos abiertos por toques dobles,
   * y que una venta (SPEC-004) se guarde mientras se cierra la caja.
   */
  async bloquearCajero(tx: Tx, cajeroId: number): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CANDADO_TURNOS}::int, ${cajeroId}::int)`;
  }
}

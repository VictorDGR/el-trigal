import { Link, Navigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { TurnoApi } from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { TarjetasStock } from '../componentes/TarjetasStock';
import { AbrirCaja } from './AbrirCaja';
import { conRespaldo } from './local/CajaLocal';

/** /caja: sin turno muestra "Abrir caja"; con turno lleva a /caja/vender. */
export function PaginaCaja() {
  const turno = useQuery({ queryKey: ['turno-actual'], queryFn: () => conRespaldo('turno-actual', () => pedir<TurnoApi | null>('/turnos/actual')) });
  if (turno.isPending) return <p className="text-center text-lg text-texto-suave">Cargando…</p>;
  if (turno.isError) return <Aviso tipo="error">{mensajeDeError(turno.error)}</Aviso>;
  if (turno.data) return <Navigate to="/caja/vender" replace />;
  return (
    <div className="flex flex-col gap-4">
      <AbrirCaja />
      <div className="mx-auto flex w-full max-w-md flex-col gap-3">
        <TarjetasStock compacto />
        <Link to="/caja/carros" className="flex min-h-14 items-center justify-center rounded-ds-lg border-2 border-borde bg-superficie text-lg font-semibold hover:bg-superficie-hundida">
          Registrar carros
        </Link>
      </div>
    </div>
  );
}

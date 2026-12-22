import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  calcularDiferencia,
  CerrarTurnoSchema,
  formatearBs,
  parsearBs,
  type ResultadoCierre,
  type ResumenTurno,
  type TurnoApi,
} from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { Diferencia } from '../componentes/Diferencia';
import { EntradaBs } from '../componentes/EntradaBs';
import { Fila } from '../componentes/Fila';
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO } from '../componentes/Formulario';
import { ModalConfirmar } from '../ui/Modal';
import { Skeleton } from '../ui/Skeleton';
import { MENSAJES_SYNC, textoPendientesCerrar } from '@el-trigal/shared';
import { useCajaLocal } from './local/CajaLocal';

interface Props {
  onCerrado: (resultado: ResultadoCierre) => void;
  onCancelar: () => void;
}

/** Resumen del turno, efectivo contado y diferencia en vivo antes de confirmar el cierre. */
export function CerrarCaja({ onCerrado, onCancelar }: Props) {
  const [contado, setContado] = useState('');
  const [observacion, setObservacion] = useState('');
  const [error, setError] = useState<string | null>(null);
  // L5: cerrar caja exige conexión y todo sincronizado (el servidor no ve la cola del dispositivo).
  const caja = useCajaLocal();
  const bloqueo = caja.pendientes > 0 ? textoPendientesCerrar(caja.pendientes) : !caja.enLinea ? MENSAJES_SYNC.necesitaConexion : null;
  const [confirmando, setConfirmando] = useState<{ efectivoContadoCentavos: number; observacion?: string } | null>(null);

  const resumen = useQuery({
    queryKey: ['turno-resumen'],
    queryFn: () => pedir<ResumenTurno & { turno: TurnoApi }>('/turnos/actual/resumen'),
    staleTime: 0,
  });

  const cerrar = useMutation({
    mutationFn: (datos: { efectivoContadoCentavos: number; observacion?: string }) =>
      pedir<ResultadoCierre>('/turnos/cerrar', { metodo: 'POST', cuerpo: datos }),
    onSuccess: onCerrado,
    onError: (e) => {
      setConfirmando(null);
      setError(mensajeDeError(e));
    },
  });

  const contadoCentavos = parsearBs(contado);
  const diferencia =
    resumen.data && contadoCentavos !== null ? calcularDiferencia(contadoCentavos, resumen.data.efectivoEsperadoCentavos) : null;

  function enviar(e: FormEvent) {
    e.preventDefault();
    const datos = CerrarTurnoSchema.safeParse({ efectivoContadoCentavos: contadoCentavos, observacion });
    if (contadoCentavos === null || !datos.success) {
      setError('Escribe el efectivo contado, por ejemplo 290 o 290,50');
      return;
    }
    setError(null);
    setConfirmando(datos.data); // se confirma en un Modal (SPEC-008 §5)
  }

  return (
    <form onSubmit={enviar} noValidate className="animate-entrar mx-auto flex w-full max-w-md flex-col gap-5 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm sm:p-6">
      <h1 className="text-3xl font-bold">Cerrar caja</h1>

      {resumen.isPending && <Skeleton className="h-56 w-full rounded-ds-lg" />}
      {resumen.isError && <Aviso tipo="error">{mensajeDeError(resumen.error)}</Aviso>}
      {resumen.data && (
        <div className="divide-y divide-borde rounded-ds-lg bg-superficie-hundida px-4">
          <Fila etiqueta="Ventas" valor={String(resumen.data.ventas)} />
          <Fila etiqueta="Efectivo inicial" valor={formatearBs(resumen.data.turno.efectivoInicialCentavos)} />
          <Fila etiqueta="Ventas en efectivo" valor={formatearBs(resumen.data.totalEfectivoCentavos)} />
          <Fila etiqueta="Ventas por QR" valor={formatearBs(resumen.data.totalQrCentavos)} />
          <Fila etiqueta="Efectivo esperado" valor={formatearBs(resumen.data.efectivoEsperadoCentavos)} fuerte />
        </div>
      )}

      {error && <Aviso tipo="error">{error}</Aviso>}

      <label className="flex flex-col gap-2" htmlFor="efectivo-contado">
        <span className="text-base font-semibold">Efectivo contado</span>
        <EntradaBs id="efectivo-contado" valor={contado} onCambiar={setContado} autoFocus />
      </label>

      {diferencia !== null && <Diferencia centavos={diferencia} grande />}

      <label className="flex flex-col gap-2">
        <span className="text-base font-semibold">Observación (opcional)</span>
        <textarea
          value={observacion}
          onChange={(e) => setObservacion(e.target.value)}
          maxLength={300}
          rows={2}
          className="rounded-ds-md border-2 border-borde-control bg-superficie px-4 py-3 text-lg outline-none focus:border-primario"
        />
      </label>

      <div className="flex flex-col gap-3">
        {bloqueo && <Aviso tipo="aviso">{bloqueo}</Aviso>}
        <button type="submit" disabled={cerrar.isPending || !resumen.data || contadoCentavos === null || bloqueo !== null} className={BOTON_PRINCIPAL}>
          {cerrar.isPending ? 'Cerrando…' : 'Confirmar cierre'}
        </button>
        <button type="button" onClick={onCancelar} className={BOTON_SECUNDARIO}>
          Volver
        </button>
      </div>

      <ModalConfirmar
        abierto={confirmando !== null}
        onCerrar={() => setConfirmando(null)}
        onConfirmar={() => confirmando && cerrar.mutate(confirmando)}
        ocupado={cerrar.isPending}
        titulo="¿Cerrar la caja?"
        textoConfirmar="Sí, cerrar caja"
        mensaje={
          resumen.data && confirmando ? (
            <div className="flex flex-col gap-3">
              <div className="divide-y divide-borde rounded-ds-md bg-superficie-hundida px-4 text-texto">
                <Fila etiqueta="Esperado" valor={formatearBs(resumen.data.efectivoEsperadoCentavos)} />
                <Fila etiqueta="Contado" valor={formatearBs(confirmando.efectivoContadoCentavos)} fuerte />
              </div>
              <Diferencia centavos={calcularDiferencia(confirmando.efectivoContadoCentavos, resumen.data.efectivoEsperadoCentavos)} grande />
              <p>Después de cerrar ya no se puede vender en este turno.</p>
            </div>
          ) : null
        }
      />
    </form>
  );
}

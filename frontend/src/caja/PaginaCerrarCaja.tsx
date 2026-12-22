import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { formatearBs, type ResultadoCierre } from '@el-trigal/shared';
import { Diferencia } from '../componentes/Diferencia';
import { Fila } from '../componentes/Fila';
import { BOTON_PRINCIPAL } from '../componentes/Formulario';
import { CerrarCaja } from './CerrarCaja';

/** /caja/cerrar: arqueo y resultado. "Listo" vuelve a "Abrir caja". */
export function PaginaCerrarCaja() {
  const navegar = useNavigate();
  const qc = useQueryClient();
  const [resultado, setResultado] = useState<ResultadoCierre | null>(null);

  if (!resultado) {
    return (
      <CerrarCaja
        onCancelar={() => navegar('/caja/vender')}
        onCerrado={(r) => {
          setResultado(r);
          qc.setQueryData(['turno-actual'], null);
          qc.removeQueries({ queryKey: ['turno-resumen'] });
        }}
      />
    );
  }

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm sm:p-6">
      <h1 className="text-3xl font-bold">Caja cerrada</h1>
      <Diferencia centavos={resultado.diferenciaCentavos} grande />
      <div className="divide-y divide-borde rounded-ds-lg bg-superficie-hundida px-4">
        <Fila etiqueta="Ventas" valor={String(resultado.ventas)} />
        <Fila etiqueta="Ventas por QR" valor={formatearBs(resultado.totalQrCentavos)} />
        <Fila etiqueta="Efectivo esperado" valor={formatearBs(resultado.efectivoEsperadoCentavos)} />
        <Fila etiqueta="Efectivo contado" valor={formatearBs(resultado.efectivoContadoCentavos)} fuerte />
      </div>
      <button type="button" onClick={() => navegar('/caja', { replace: true })} className={BOTON_PRINCIPAL}>
        Listo
      </button>
    </section>
  );
}

import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AbrirTurnoSchema, parsearBs, type TurnoApi } from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { EntradaBs } from '../componentes/EntradaBs';
import { BOTON_PRINCIPAL } from '../componentes/Formulario';
import { MENSAJES_SYNC } from '@el-trigal/shared';
import { useCajaLocal } from './local/CajaLocal';
import { TecladoNumerico } from '../ui/TecladoNumerico';
import { PUNTERO_FINO, usarMedia } from '../portal/portada/usarMedia';

/** Montos de apertura frecuentes (toque rápido). */
const ATAJOS = [50, 100, 150, 200];

/** Agrega un dígito al monto escrito: hasta 6 cifras enteras y 2 decimales si ya hay coma. */
function agregarDigitoBs(actual: string, d: string): string {
  const [entero = '', decimales] = actual.split(',');
  if (decimales !== undefined) return decimales.length >= 2 ? actual : actual + d;
  if (entero.length >= 6) return actual;
  return entero === '0' ? d : actual + d;
}

export function AbrirCaja() {
  const qc = useQueryClient();
  const navegar = useNavigate();
  const [monto, setMonto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { enLinea } = useCajaLocal(); // abrir caja necesita conexión (SPEC-015 §5)
  // En el celular no se abre el teclado del sistema: se usa el teclado grande de abajo.
  const pc = usarMedia(PUNTERO_FINO);
  const escribir = (nuevo: string) => {
    setMonto(nuevo);
    setError(null);
  };

  const abrir = useMutation({
    mutationFn: (efectivoInicialCentavos: number) =>
      pedir<TurnoApi>('/turnos/abrir', { metodo: 'POST', cuerpo: { efectivoInicialCentavos } }),
    onSuccess: (turno) => {
      qc.setQueryData(['turno-actual'], turno);
      navegar('/caja/vender', { replace: true });
    },
    onError: (e) => {
      setError(mensajeDeError(e));
      void qc.invalidateQueries({ queryKey: ['turno-actual'] }); // p. ej. "Ya tienes un turno abierto"
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    const centavos = parsearBs(monto);
    const datos = AbrirTurnoSchema.safeParse({ efectivoInicialCentavos: centavos });
    if (centavos === null || !datos.success) {
      setError('Escribe el efectivo inicial, por ejemplo 150 o 150,50');
      return;
    }
    setError(null);
    abrir.mutate(datos.data.efectivoInicialCentavos);
  }

  return (
    <form onSubmit={enviar} noValidate className="animate-entrar mx-auto flex w-full max-w-md flex-col gap-5 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm sm:p-6">
      <div>
        <h1 className="text-3xl font-bold">Abrir caja</h1>
        <p className="mt-1 text-lg text-texto-suave">¿Con cuánto efectivo empiezas?</p>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <label className="flex flex-col gap-2" htmlFor="efectivo-inicial">
        <span className="text-base font-semibold">Efectivo inicial</span>
        <EntradaBs id="efectivo-inicial" valor={monto} onCambiar={escribir} autoFocus={pc} />
      </label>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Montos frecuentes">
        {ATAJOS.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => escribir(String(n))}
            className="ds-mueve min-h-12 min-w-16 flex-1 rounded-full border border-borde bg-superficie-hundida px-2 text-lg font-semibold whitespace-nowrap tabular-nums transition-[transform,background-color] duration-160 ease-presion active:scale-[0.97] active:duration-0"
          >
            {n} Bs
          </button>
        ))}
      </div>
      <TecladoNumerico onDigito={(d) => escribir(agregarDigitoBs(monto, d))} onBorrar={() => escribir(monto.slice(0, -1))} onLimpiar={() => escribir('')} deshabilitado={abrir.isPending} />
      <button type="submit" disabled={abrir.isPending || !enLinea} className={BOTON_PRINCIPAL}>
        {!enLinea ? `Abrir caja · ${MENSAJES_SYNC.necesitaConexion}` : abrir.isPending ? 'Abriendo…' : 'Abrir caja'}
      </button>
    </form>
  );
}

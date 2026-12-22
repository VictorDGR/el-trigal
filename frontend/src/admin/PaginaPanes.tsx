import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EditarTipoPanSchema, formatearBs, parsearBs, type EditarTipoPanEntrada, type TipoPanApi } from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { EntradaBs } from '../componentes/EntradaBs';
import { BOTON_PRINCIPAL, Campo, ENTRADA } from '../componentes/Formulario';
import { esHamburguesa, nombreCorto } from '../caja/venta';
import { IconoHamburguesa, IconoPanNormal } from '../ui/iconos';
import { ModalConfirmar } from '../ui/Modal';

const CONFIRMACION = 'El nuevo precio aplica desde ahora. Las ventas anteriores no cambian.';

/** Admin → Panes (SPEC-007 §1): precio, % de vendaje, umbral y panes por lata. */
export function PaginaPanes() {
  const tipos = useQuery({ queryKey: ['tipos-pan'], queryFn: () => pedir<TipoPanApi[]>('/tipos-pan') });
  return (
    <section className="flex flex-col gap-4">
      <h1 className="animate-entrar text-3xl font-bold">Panes</h1>
      <Aviso tipo="info">{CONFIRMACION}</Aviso>
      {tipos.isError && <Aviso tipo="error">{mensajeDeError(tipos.error)}</Aviso>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {tipos.data?.map((t) => <FormPan key={`${t.id}-${t.precioCentavos}-${t.vendajePorcentaje}-${t.umbralVendajeCentavos}-${t.panesPorLata}`} tipo={t} />)}
      </div>
    </section>
  );
}

const centavosATexto = (c: number) => formatearBs(c).replace('Bs ', '').replace(/\./g, '');

function FormPan({ tipo }: { tipo: TipoPanApi }) {
  const qc = useQueryClient();
  const [precio, setPrecio] = useState(centavosATexto(tipo.precioCentavos));
  const [vendaje, setVendaje] = useState(String(tipo.vendajePorcentaje));
  const [umbral, setUmbral] = useState(centavosATexto(tipo.umbralVendajeCentavos));
  const [porLata, setPorLata] = useState(String(tipo.panesPorLata));
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const [porConfirmar, setPorConfirmar] = useState<EditarTipoPanEntrada | null>(null);

  const guardar = useMutation({
    mutationFn: (cuerpo: object) => pedir<TipoPanApi>(`/tipos-pan/${tipo.id}`, { metodo: 'PATCH', cuerpo }),
    onSuccess: () => {
      setPorConfirmar(null);
      setGuardado(true);
      void qc.invalidateQueries({ queryKey: ['tipos-pan'] });
    },
    onError: (e) => {
      setPorConfirmar(null);
      setError(mensajeDeError(e));
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    setGuardado(false);
    const precioCentavos = parsearBs(precio);
    const umbralVendajeCentavos = parsearBs(umbral);
    if (precioCentavos === null || umbralVendajeCentavos === null) {
      setError('Escribe los montos en Bs, por ejemplo 0,80 o 10');
      return;
    }
    const cambios = {
      ...(precioCentavos !== tipo.precioCentavos && { precioCentavos }),
      ...(Number(vendaje) !== tipo.vendajePorcentaje && { vendajePorcentaje: Number(vendaje) }),
      ...(umbralVendajeCentavos !== tipo.umbralVendajeCentavos && { umbralVendajeCentavos }),
      ...(Number(porLata) !== tipo.panesPorLata && { panesPorLata: Number(porLata) }),
    };
    const d = EditarTipoPanSchema.safeParse(cambios);
    if (!d.success) {
      setError(d.error.issues[0]?.message ?? 'Datos inválidos');
      return;
    }
    setError(null);
    setPorConfirmar(d.data); // se confirma en un Modal
  }

  const soloDigitos = (v: string) => v.replace(/\D/g, '').slice(0, 3);
  return (
    <form onSubmit={enviar} noValidate className="animate-entrar flex flex-col gap-3 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm">
      <h2 className="flex items-center gap-3 text-2xl font-bold">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-acento-suave text-primario">{esHamburguesa(tipo) ? <IconoHamburguesa /> : <IconoPanNormal />}</span>
        {nombreCorto(tipo.nombre)}
      </h2>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {guardado && <Aviso tipo="exito">Guardado. Aplica a las ventas desde ahora.</Aviso>}
      <Campo etiqueta="Precio por pan">
        <EntradaBs valor={precio} onCambiar={setPrecio} />
      </Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="% de vendaje">
          <input inputMode="numeric" value={vendaje} onChange={(e) => setVendaje(soloDigitos(e.target.value))} className={ENTRADA} />
        </Campo>
        <Campo etiqueta="Panes por lata">
          <input inputMode="numeric" value={porLata} onChange={(e) => setPorLata(soloDigitos(e.target.value))} className={ENTRADA} />
        </Campo>
      </div>
      <Campo etiqueta="Vendaje desde (monto mínimo por línea)">
        <EntradaBs valor={umbral} onCambiar={setUmbral} />
      </Campo>
      <button type="submit" disabled={guardar.isPending} className={BOTON_PRINCIPAL}>
        {guardar.isPending ? 'Guardando…' : 'Guardar'}
      </button>
      <ModalConfirmar
        abierto={porConfirmar !== null}
        onCerrar={() => setPorConfirmar(null)}
        onConfirmar={() => porConfirmar && guardar.mutate(porConfirmar)}
        ocupado={guardar.isPending}
        titulo={`¿Guardar los cambios de ${nombreCorto(tipo.nombre)}?`}
        mensaje={CONFIRMACION}
        textoConfirmar="Guardar"
      />
    </form>
  );
}

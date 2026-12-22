import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  EditarCarroSchema,
  fechaNegocio,
  formatearFechaHora,
  problemaLatas,
  textoCarro,
  type CarroApi,
  type TipoPanApi,
} from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { CamposCarro, numerosCarro, type ValoresCarro } from '../componentes/CamposCarro';
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO, Campo, ENTRADA } from '../componentes/Formulario';
import { TarjetasStock } from '../componentes/TarjetasStock';
import { Modal, ModalConfirmar } from '../ui/Modal';
import { nombreCorto } from '../caja/venta';

/** Admin → Carros: ver por fecha, corregir y eliminar registros erróneos. */
export function PaginaCarrosAdmin() {
  const hoy = fechaNegocio();
  const [fecha, setFecha] = useState(hoy);
  const carros = useQuery({ queryKey: ['carros', fecha], queryFn: () => pedir<CarroApi[]>(`/carros?fecha=${fecha}`) });
  const tipos = useQuery({ queryKey: ['tipos-pan'], queryFn: () => pedir<TipoPanApi[]>('/tipos-pan') });

  return (
    <section className="flex flex-col gap-4">
      <h1 className="animate-entrar text-3xl font-bold">Carros</h1>
      <div className="max-w-xs">
        <Campo etiqueta="Fecha">
          <input type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value || hoy)} className={ENTRADA} />
        </Campo>
      </div>
      <TarjetasStock fecha={fecha} />
      {carros.isError && <Aviso tipo="error">{mensajeDeError(carros.error)}</Aviso>}
      {carros.data?.length === 0 && <Aviso tipo="info">No hay carros registrados en esta fecha.</Aviso>}
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {carros.data?.map((c) => <FilaCarro key={c.id} carro={c} tipos={tipos.data ?? []} fecha={fecha} />)}
      </ul>
    </section>
  );
}

function FilaCarro({ carro: c, tipos, fecha }: { carro: CarroApi; tipos: TipoPanApi[]; fecha: string }) {
  const qc = useQueryClient();
  const inicial: ValoresCarro = {
    tipoPanId: c.tipoPanId,
    panesPorLata: String(c.panesPorLata),
    latasCompletas: String(c.latasCompletas),
    panesUltimaLata: String(c.panesUltimaLata),
  };
  const [editando, setEditando] = useState(false);
  const [valores, setValores] = useState(inicial);
  const [error, setError] = useState<string | null>(null);
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);

  const refrescar = () => {
    void qc.invalidateQueries({ queryKey: ['carros', fecha] });
    void qc.invalidateQueries({ queryKey: ['stock'] });
  };
  const editar = useMutation({
    mutationFn: (cuerpo: object) => pedir<CarroApi>(`/carros/${c.id}`, { metodo: 'PATCH', cuerpo }),
    onSuccess: () => {
      setEditando(false);
      refrescar();
    },
    onError: (e) => setError(mensajeDeError(e)),
  });
  const eliminar = useMutation({
    mutationFn: () => pedir<{ ok: true }>(`/carros/${c.id}`, { metodo: 'DELETE' }),
    onSuccess: () => {
      setConfirmarEliminar(false);
      refrescar();
    },
    onError: (e) => {
      setConfirmarEliminar(false);
      setError(mensajeDeError(e));
    },
  });

  const n = numerosCarro(valores);
  const problema = problemaLatas(n);

  function guardar(e: FormEvent) {
    e.preventDefault();
    const datos = EditarCarroSchema.safeParse(n);
    if (!datos.success || problema) {
      setError(problema ?? datos.error?.issues[0]?.message ?? 'Datos inválidos');
      return;
    }
    setError(null);
    editar.mutate(datos.data);
  }

  return (
    <li className="animate-aparecer flex flex-col gap-3 rounded-ds-lg border border-borde bg-superficie p-4 shadow-ds-sm">
      <div className="flex flex-wrap items-center gap-x-3">
        <span className="text-xl font-bold">N.º {c.numeroDelDia}</span>
        <span className="text-lg">{nombreCorto(c.tipoPanNombre)}</span>
        <span className="ml-auto text-xl font-bold tabular-nums">{c.totalPanes} panes</span>
        <span className="w-full text-sm text-texto-suave">
          {textoCarro(c)} · {c.registradoPorNombre} · {formatearFechaHora(c.registradoEn)}
        </span>
      </div>
      {error && !editando && <Aviso tipo="error">{error}</Aviso>}
      <Modal abierto={editando} onCerrar={() => { setEditando(false); setValores(inicial); setError(null); }} titulo={`Corregir carro N.º ${c.numeroDelDia}`} ancho="lg">
        <form onSubmit={guardar} noValidate className="flex flex-col gap-3">
          {error && <Aviso tipo="error">{error}</Aviso>}
          <CamposCarro tipos={tipos} valores={valores} onCambiar={(v) => { setValores(v); setError(null); }} />
          {!problema && <p className="font-semibold">Nuevo total: {textoCarro(n)}</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="submit" disabled={editar.isPending} className={`${BOTON_PRINCIPAL} sm:w-auto`}>
              Guardar
            </button>
            <button type="button" onClick={() => { setEditando(false); setValores(inicial); setError(null); }} className={BOTON_SECUNDARIO}>
              Cancelar
            </button>
          </div>
        </form>
      </Modal>
      <ModalConfirmar
        abierto={confirmarEliminar}
        onCerrar={() => setConfirmarEliminar(false)}
        onConfirmar={() => eliminar.mutate()}
        ocupado={eliminar.isPending}
        peligro
        titulo={`¿Eliminar el carro N.º ${c.numeroDelDia}?`}
        mensaje={`${c.totalPanes} panes de ${nombreCorto(c.tipoPanNombre).toLowerCase()}. Los demás carros conservan su número.`}
        textoConfirmar="Eliminar"
      />
      {(
        <div className="flex gap-2">
          <button type="button" onClick={() => setEditando(true)} className={`${BOTON_SECUNDARIO} flex-1`}>
            Corregir
          </button>
          <button
            type="button"
            disabled={eliminar.isPending}
            onClick={() => setConfirmarEliminar(true)}
            className={`${BOTON_SECUNDARIO} flex-1 text-peligro`}
          >
            Eliminar
          </button>
        </div>
      )}
    </li>
  );
}

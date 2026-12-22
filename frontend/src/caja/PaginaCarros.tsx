import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  calcularTotalCarro,
  CrearCarroSchema,
  fechaNegocio,
  MENSAJES_SYNC,
  formatearFechaHora,
  problemaLatas,
  textoCarro,
  type CarroApi,
} from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { CamposCarro, numerosCarro, type ValoresCarro } from '../componentes/CamposCarro';
import { BOTON_PRINCIPAL, Campo, ENTRADA } from '../componentes/Formulario';
import { TarjetasStock } from '../componentes/TarjetasStock';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoCarro } from '../ui/iconos';
import { SkeletonTarjetas } from '../ui/Skeleton';
import { nombreCorto } from './venta';
import { conRespaldo, useCajaLocal } from './local/CajaLocal';
import { IconoReloj } from '../ui/iconos';

const VACIO: ValoresCarro = { tipoPanId: null, panesPorLata: '', latasCompletas: '', panesUltimaLata: '' };

/** /caja/carros: registrar carros que salen del horno y ver los del día. */
export function PaginaCarros() {
  const qc = useQueryClient();
  const hoy = fechaNegocio();
  const [fecha, setFecha] = useState(hoy);
  const [valores, setValores] = useState<ValoresCarro>(VACIO);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState<{ numeroDelDia: number | null; totalPanes: number } | null>(null);
  const [registrando, setRegistrando] = useState(false);

  // SPEC-015: el carro de hoy se guarda primero en el dispositivo (número al sincronizar); otra fecha necesita conexión.
  const caja = useCajaLocal();
  const tipos = caja.catalogo?.tipos ?? null;
  const carros = useQuery({ queryKey: ['carros', fecha], queryFn: () => conRespaldo(`carros:${fecha}`, () => pedir<CarroApi[]>(`/carros?fecha=${fecha}`)) });
  const esHoy = fecha === hoy;
  const locales = esHoy ? caja.elementos.filter((e) => e.tipo === 'CARRO') : [];
  const nombreTipo = (id: number) => nombreCorto(tipos?.find((t) => t.id === id)?.nombre ?? 'Pan');

  const n = numerosCarro(valores);
  const completo = valores.tipoPanId !== null && valores.panesPorLata !== '' && valores.latasCompletas !== '';
  const problema = completo ? problemaLatas(n) : null;
  const siguiente = (carros.data ?? []).reduce((m, c) => Math.max(m, c.numeroDelDia), 0) + 1;
  const numeroConocido = caja.enLinea && locales.length === 0;

  const crear = useMutation({
    mutationFn: (cuerpo: object) => pedir<CarroApi>('/carros', { metodo: 'POST', cuerpo }),
    onSuccess: (c) => {
      setGuardado(c);
      setValores({ ...VACIO, tipoPanId: c.tipoPanId, panesPorLata: String(c.panesPorLata) });
      void qc.invalidateQueries({ queryKey: ['carros', fecha] });
      void qc.invalidateQueries({ queryKey: ['stock'] });
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardado(null);
    const datos = CrearCarroSchema.safeParse({ fecha, ...n });
    if (!datos.success) {
      setError(valores.tipoPanId === null ? 'Elige el tipo de pan' : (datos.error.issues[0]?.message ?? 'Datos inválidos'));
      return;
    }
    setError(null);
    if (!esHoy) {
      crear.mutate(datos.data);
      return;
    }
    setRegistrando(true);
    const { fecha: _f, ...latas } = datos.data;
    void _f;
    caja
      .registrarCarro(latas)
      .then(() => {
        setGuardado({ numeroDelDia: null, totalPanes: calcularTotalCarro(latas) });
        setValores({ ...VACIO, tipoPanId: latas.tipoPanId, panesPorLata: String(latas.panesPorLata) });
      })
      .catch((err: unknown) => setError(mensajeDeError(err)))
      .finally(() => setRegistrando(false));
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="animate-entrar text-3xl font-bold">Carros</h1>

      <TarjetasStock fecha={fecha === hoy ? undefined : fecha} compacto />

      <form onSubmit={guardar} noValidate className="animate-entrar flex flex-col gap-4 rounded-ds-xl border border-borde bg-superficie p-4 shadow-ds-sm sm:p-5">
        <Campo etiqueta="Fecha">
          <input
            type="date"
            value={fecha}
            max={hoy}
            onChange={(e) => {
              setFecha(e.target.value || hoy);
              setGuardado(null);
            }}
            className={ENTRADA}
          />
        </Campo>

        {!tipos && !caja.enLinea && <Aviso tipo="error">Sin conexión y sin catálogo guardado: conéctate una vez para descargar los tipos de pan.</Aviso>}
        {tipos && <CamposCarro tipos={tipos} valores={valores} onCambiar={(v) => { setValores(v); setError(null); setGuardado(null); }} />}

        {completo && !problema && (
          <p key={siguiente + textoCarro(n)} className="animate-aparecer rounded-ds-lg border-2 border-acento bg-acento-suave px-4 py-3 text-xl font-bold text-sobre-acento" data-prueba="vista-previa">
            {esHoy && !numeroConocido ? 'Carro (nro. al sincronizar)' : `Carro N.º ${siguiente}`} · {textoCarro(n)}
          </p>
        )}
        {(problema || error) && <Aviso tipo="error">{problema ?? error}</Aviso>}
        {guardado && (
          <Aviso tipo="exito">
            {guardado.numeroDelDia !== null ? `Carro N.º ${guardado.numeroDelDia}` : 'Carro'} registrado · {guardado.totalPanes} panes{guardado.numeroDelDia === null && !caja.enLinea ? ' · el número se asigna al sincronizar' : ''}
          </Aviso>
        )}

        <button type="submit" disabled={crear.isPending || registrando || !completo || problema !== null || (!esHoy && !caja.enLinea)} className={BOTON_PRINCIPAL}>
          {!esHoy && !caja.enLinea ? `Registrar carro · ${MENSAJES_SYNC.necesitaConexion}` : crear.isPending || registrando ? 'Guardando…' : 'Registrar carro'}
        </button>
      </form>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Carros del {fecha === hoy ? 'día' : fecha.split('-').reverse().join('/')}</h2>
        {carros.isError && <Aviso tipo="error">{mensajeDeError(carros.error)}</Aviso>}
        {carros.isPending && <SkeletonTarjetas cantidad={2} alto="h-16" />}
        {locales.length > 0 && (
          <ul className="flex flex-col gap-2" aria-label="Carros sin sincronizar">
            {locales.map((e) =>
              e.tipo === 'CARRO' ? (
                <li key={e.uuid} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-ds-lg border px-4 py-3 ${e.estado === 'RECHAZADA' ? 'border-peligro/40 bg-peligro-suave' : 'border-borde bg-superficie-hundida'}`}>
                  <IconoReloj className="h-5 w-5 text-texto-suave" />
                  <span className="text-lg font-bold">Carro (nro. al sincronizar)</span>
                  <span className="text-lg">{nombreTipo(e.datos.tipoPanId)}</span>
                  <span className="ml-auto text-xl font-bold tabular-nums">{calcularTotalCarro(e.datos)} panes</span>
                  {e.estado === 'RECHAZADA' && <span className="w-full text-sm font-semibold text-peligro">{e.motivo}. Avisa al administrador</span>}
                </li>
              ) : null,
            )}
          </ul>
        )}
        {carros.data?.length === 0 && locales.length === 0 && <EstadoVacio icono={<IconoCarro />} titulo="Todavía no hay carros" texto="Registra cada carro que sale del horno; aquí verás la lista del día." />}
        <ul className="flex flex-col gap-2">
          {carros.data?.map((c) => (
            <li key={c.id} className="animate-aparecer flex flex-wrap items-center gap-x-3 gap-y-1 rounded-ds-lg border border-borde bg-superficie px-4 py-3 shadow-ds-sm">
              <span className="text-lg font-bold">N.º {c.numeroDelDia}</span>
              <span className="text-lg">{nombreCorto(c.tipoPanNombre)}</span>
              <span className="ml-auto text-xl font-bold tabular-nums">{c.totalPanes} panes</span>
              <span className="w-full text-sm text-texto-suave">
                {textoCarro(c)} · {c.registradoPorNombre} · {formatearFechaHora(c.registradoEn).slice(-5)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

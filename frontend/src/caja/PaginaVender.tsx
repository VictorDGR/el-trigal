import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  formatearBs,
  formatearFecha,
  formatearFechaHora,
  generarUuid,
  MENSAJES_SYNC,
  textoPendientesCerrar,
  parsearBs,
  textoEntrega,
  type ClienteApi,
  type ListaReservasCajaApi,
  type MetodoPago,
  type ReservaApi,
  type ModoVenta,
  type TipoPanApi,
  type TurnoApi,
  type VentaApi,
} from '@el-trigal/shared';
import { ErrorApi, mensajeDeError, pedir } from '../api/cliente';
import { Boton, clasesBoton } from '../ui/Boton';
import { CampoMonto } from '../ui/CampoMonto';
import { cx } from '../ui/cx';
import { IconoAmbos, IconoBilletes, IconoCheck, IconoHamburguesa, IconoPanNormal, IconoQr } from '../ui/iconos';
import { SelectorSegmentado, SelectorTarjetas } from '../ui/Selector';
import { Tarjeta } from '../ui/Tarjeta';
import { TecladoNumerico } from '../ui/TecladoNumerico';
import { useAvisosReservas, useOcultarNavInferior } from './LayoutCaja';
import { Aviso } from '../componentes/Aviso';
import { Modal } from '../ui/Modal';
import { textoEntrega as textoEntregaReserva } from '../portal/reservas/texto';
import { CLAVE_LISTA_RESERVAS } from './reservas/PaginaReservasCaja';
import { CLAVE_RESUMEN_RESERVAS } from './reservas/usarAvisosReservas';
import { SelectorCliente } from './SelectorCliente';
import { conRespaldo, useCajaLocal } from './local/CajaLocal';
import { agregarDigito, atajos, esHamburguesa, lineaPantalla, nombreCorto, type LineaPantalla } from './venta';

type Seleccion = number | 'AMBOS' | null;
/** Duración de la confirmación en el botón Cobrar (SPEC-008 §4: confirmar en el lugar). */
const MS_CONFIRMACION = 1200;

export function PaginaVender() {
  const qc = useQueryClient();
  const turno = useQuery({ queryKey: ['turno-actual'], queryFn: () => conRespaldo('turno-actual', () => pedir<TurnoApi | null>('/turnos/actual')) });
  // SPEC-015: los precios salen del catálogo guardado en el dispositivo (el mismo con y sin conexión).
  const caja = useCajaLocal();
  const [registrando, setRegistrando] = useState(false);

  const [seleccion, setSeleccion] = useState<Seleccion>(null);
  const [modo, setModo] = useState<ModoVenta>('CANTIDAD');
  const [valores, setValores] = useState<Record<number, string>>({});
  const [campoActivo, setCampoActivo] = useState<number | null>(null);
  const [metodo, setMetodo] = useState<MetodoPago>('EFECTIVO');
  const [cliente, setCliente] = useState<ClienteApi | null>(null);
  const [recibido, setRecibido] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmada, setConfirmada] = useState<object | null>(null);
  // SPEC-012: venta que entrega una reserva
  const [reserva, setReserva] = useState<{ id: number; cliente: string } | null>(null);
  const [buscandoReserva, setBuscandoReserva] = useState(false);
  const ubicacion = useLocation();
  const avisos = useAvisosReservas();

  const lista: TipoPanApi[] = caja.catalogo?.tipos ?? [];
  // L7: con conexión y el día cerrado no se cobra (SPEC-014). Sin conexión se cobra y el servidor lo marca.
  const diaCerrado = caja.enLinea && caja.catalogo?.diaCerrado === true;
  const ambosDisponible = lista.length === 2;
  const tiposElegidos: TipoPanApi[] = seleccion === 'AMBOS' ? lista : lista.filter((t) => t.id === seleccion);
  const modoEfectivo: ModoVenta = seleccion === 'AMBOS' ? 'CANTIDAD' : modo;
  const campo = campoActivo ?? tiposElegidos[0]?.id ?? null;
  const tipoDelCampo = lista.find((t) => t.id === campo) ?? null;

  // Ayuda en vivo con calcularLinea de /shared (la misma fórmula que usa el backend).
  const lineas: LineaPantalla[] = tiposElegidos
    .map((t) => lineaPantalla(t, modoEfectivo, valores[t.id] ?? ''))
    .filter((l): l is LineaPantalla => l !== null);
  const validas = lineas.filter((l) => l.resultado);
  const hayErrores = lineas.some((l) => l.error);
  const totalCentavos = validas.reduce((s, l) => s + (l.resultado?.montoCentavos ?? 0), 0);
  const totalPanes = validas.reduce((s, l) => s + (l.resultado?.panesEntregados ?? 0), 0);
  const listo = validas.length > 0 && !hayErrores && !diaCerrado;
  const ocupado = registrando;
  const ventaEnCurso = seleccion !== null || confirmada !== null;

  // En el celular, el menú inferior se oculta mientras hay una venta en curso (no compite con Cobrar).
  useOcultarNavInferior(ventaEnCurso);

  // La confirmación en el botón dura 1,2 s y vuelve sola.
  useEffect(() => {
    if (!confirmada) return;
    const id = window.setTimeout(() => setConfirmada(null), MS_CONFIRMACION);
    return () => window.clearTimeout(id);
  }, [confirmada]);

  const crear = useMutation({
    mutationFn: (cuerpo: object) => pedir<VentaApi>('/ventas', { metodo: 'POST', cuerpo }),
    onSuccess: (venta) => {
      setConfirmada(venta);
      reiniciar();
      void qc.invalidateQueries({ queryKey: ['turno-resumen'] });
      void qc.invalidateQueries({ queryKey: ['stock'] });
      void qc.invalidateQueries({ queryKey: ['ventas-turno'] });
      void qc.invalidateQueries({ queryKey: CLAVE_LISTA_RESERVAS });
      void qc.invalidateQueries({ queryKey: CLAVE_RESUMEN_RESERVAS });
    },
    onError: (e) => {
      setError(mensajeDeError(e));
      if (e instanceof ErrorApi && e.status === 409) void qc.invalidateQueries({ queryKey: ['turno-actual'] });
    },
  });

  function reiniciar() {
    setSeleccion(null);
    setModo('CANTIDAD');
    setValores({});
    setCampoActivo(null);
    setMetodo('EFECTIVO');
    setCliente(null);
    setRecibido('');
    setError(null);
    setReserva(null);
  }

  /** "Entregar" (SPEC-012 §6.3): prellena tipos, cantidades (por cantidad) y cliente de la reserva. */
  function aplicarReserva(r: ReservaApi) {
    const ids = r.lineas.map((l) => l.tipoPanId);
    setSeleccion(ids.length > 1 && ambosDisponible ? 'AMBOS' : (ids[0] ?? null));
    setModo('CANTIDAD');
    setValores(Object.fromEntries(r.lineas.map((l) => [l.tipoPanId, String(l.cantidad)])));
    setCampoActivo(null);
    setError(null);
    setConfirmada(null);
    if (r.cliente) setCliente({ id: r.cliente.id, nombre: r.cliente.nombre, celular: r.cliente.celular, ciNit: null, direccionTienda: null });
    setReserva({ id: r.id, cliente: r.cliente?.nombre ?? '' });
  }

  // Llegada desde Caja → Reservas → "Entregar".
  const reservaInicial = (ubicacion.state as { reserva?: ReservaApi } | null)?.reserva;
  const aplicada = useRef(false);
  useEffect(() => {
    if (!reservaInicial || aplicada.current || !caja.catalogo) return;
    aplicada.current = true;
    aplicarReserva(reservaInicial);
    window.history.replaceState({}, ''); // al recargar no se vuelve a aplicar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reservaInicial, caja.catalogo]);

  function elegir(s: Seleccion) {
    setSeleccion(s);
    setValores({});
    setCampoActivo(null);
    setError(null);
    setConfirmada(null);
  }

  function escribir(transformar: (actual: string) => string) {
    if (campo === null) return;
    setError(null);
    setValores((v) => ({ ...v, [campo]: transformar(v[campo] ?? '') }));
  }

  function confirmar() {
    if (!listo || crear.isPending || registrando || !turno.data) return;
    setError(null);
    const lineasVenta = validas.map((l) => ({ tipoPanId: l.tipo.id, modo: l.modo, valor: l.valor }));
    if (reserva) {
      // "Entregar" una reserva necesita conexión (SPEC-015 §5): va por POST /api/ventas, con uuid (idempotente).
      crear.mutate({ lineas: lineasVenta, clienteId: cliente?.id ?? null, metodoPago: metodo, reservaId: reserva.id, uuid: generarUuid() });
      return;
    }
    // SPEC-015 §3: primero en el dispositivo; con conexión sale enseguida.
    setRegistrando(true);
    caja
      .cobrar({ turnoId: turno.data.id, lineas: lineasVenta, clienteId: cliente?.id ?? null, metodoPago: metodo })
      .then((v) => {
        setConfirmada(v);
        reiniciar();
        void qc.invalidateQueries({ queryKey: ['ventas-turno'] });
      })
      .catch((e: unknown) => setError(mensajeDeError(e)))
      .finally(() => setRegistrando(false));
  }

  // PC: números, Retroceso y Enter = Cobrar (fuera de los campos de texto).
  const teclado = useRef({ escribir, confirmar });
  teclado.current = { escribir, confirmar };
  useEffect(() => {
    function alPresionar(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (/^\d$/.test(e.key)) teclado.current.escribir((v) => agregarDigito(v, e.key));
      else if (e.key === 'Backspace') teclado.current.escribir((v) => v.slice(0, -1));
      else if (e.key === 'Enter') teclado.current.confirmar();
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', alPresionar);
    return () => window.removeEventListener('keydown', alPresionar);
  }, []);

  if (turno.isError) return <MensajeError>{mensajeDeError(turno.error)}</MensajeError>;
  if (!turno.isPending && !turno.data) return <Navigate to="/caja" replace />;
  if (turno.isPending || !caja.catalogo) {
    return caja.enLinea || turno.isPending ? (
      <p className="text-center text-lg text-texto-suave">Cargando…</p>
    ) : (
      <MensajeError>Sin conexión y sin catálogo guardado: conéctate una vez para descargar los precios.</MensajeError>
    );
  }
  if (!turno.data) return <Navigate to="/caja" replace />;

  const recibidoCentavos = parsearBs(recibido);
  const cambio = recibidoCentavos !== null && recibido.trim() !== '' ? recibidoCentavos - totalCentavos : null;
  const iconoTipo = (t: TipoPanApi) => (esHamburguesa(t) ? <IconoHamburguesa /> : <IconoPanNormal />);

  return (
    <div className={cx('flex flex-col gap-3 md:pb-4', ventaEnCurso ? 'pb-56' : 'pb-4')}>
      {/* Turno abierto */}
      <div className="animate-entrar flex items-center gap-2 text-sm text-texto-suave">
        <span className="h-2.5 w-2.5 rounded-full bg-exito" aria-hidden="true" />
        <span>
          Caja abierta · {formatearFechaHora(turno.data.abiertoEn).slice(-5)}
        </span>
        {caja.pendientes > 0 || !caja.enLinea ? (
          // L5: cerrar caja exige conexión y todo sincronizado; el bloqueo lo hace la caja.
          <span className="ml-auto text-right text-sm font-semibold text-texto-suave" data-prueba="cerrar-bloqueado">
            {caja.pendientes > 0 ? textoPendientesCerrar(caja.pendientes) : `Cerrar caja · ${MENSAJES_SYNC.necesitaConexion}`}
          </span>
        ) : (
          <Link to="/caja/cerrar" className={cx(clasesBoton({ variante: 'fantasma', tamano: 'md' }), 'ml-auto -mr-2 text-sm')}>
            Cerrar caja
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:items-start">
        {/* Columna izquierda: tipo, modo, valor y teclado */}
        <Tarjeta className="animate-entrar flex flex-col gap-3" style={{ animationDelay: '40ms' }}>
          <SelectorTarjetas
            etiqueta="Tipo de pan"
            valor={seleccion}
            onCambiar={(v) => elegir(v)}
            opciones={[
              ...lista.map((t) => ({ valor: t.id as Seleccion & number, titulo: partible(nombreCorto(t.nombre)), subtitulo: formatearBs(t.precioCentavos), icono: iconoTipo(t) })),
              ...(ambosDisponible ? [{ valor: 'AMBOS' as const, titulo: 'Ambos', subtitulo: '2 tipos', icono: <IconoAmbos /> }] : []),
            ] as { valor: number | 'AMBOS'; titulo: string; subtitulo?: string; icono?: React.ReactNode }[]}
          />

          {seleccion === null ? (
            <p className="animate-aparecer rounded-ds-md bg-superficie-hundida px-4 py-8 text-center text-lg text-texto-suave">Elige el tipo de pan para empezar</p>
          ) : (
            // Los controles aparecen deslizándose al elegir (o cambiar) el tipo de pan
            <div key={String(seleccion)} className="animate-aparecer flex flex-col gap-3">
              {seleccion !== 'AMBOS' && (
                <SelectorSegmentado
                  etiqueta="Modo de venta"
                  valor={modo}
                  onCambiar={(m) => {
                    setModo(m);
                    setValores({});
                    setError(null);
                  }}
                  opciones={[
                    { valor: 'CANTIDAD', texto: 'Por cantidad' },
                    { valor: 'BOLIVIANOS', texto: 'Por Bs' },
                  ]}
                />
              )}

              {/* Visor del valor (en "Ambos", uno por tipo; se toca para elegir cuál escribe el teclado) */}
              <div role={tiposElegidos.length > 1 ? 'radiogroup' : undefined} aria-label="Cantidad a escribir" className={cx('grid gap-2', tiposElegidos.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
                {tiposElegidos.map((t) => {
                  const activo = campo === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role={tiposElegidos.length > 1 ? 'radio' : undefined}
                      aria-checked={tiposElegidos.length > 1 ? activo : undefined}
                      onClick={() => setCampoActivo(t.id)}
                      className={cx(
                        'flex min-h-20 flex-col justify-center rounded-ds-md border-2 px-4 text-left transition-colors duration-150',
                        activo ? 'border-primario bg-superficie' : 'border-borde bg-superficie-hundida',
                      )}
                    >
                      <span className="text-sm text-texto-suave">
                        {tiposElegidos.length > 1 ? `Panes ${nombreCorto(t.nombre).toLowerCase()}` : modoEfectivo === 'BOLIVIANOS' ? 'Monto en Bs' : 'Cantidad de panes'}
                      </span>
                      {/* La cifra sube como un contador al cambiar (140 ms) */}
                      <span className="overflow-hidden text-right text-monto font-bold tabular-nums" data-prueba="visor">
                        <span key={valores[t.id] || '0'} className="inline-block animate-cifra">
                          {modoEfectivo === 'BOLIVIANOS' ? `Bs ${valores[t.id] || '0'}` : valores[t.id] || '0'}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-2" role="group" aria-label="Atajos">
                {atajos(modoEfectivo, tipoDelCampo).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => escribir(() => String(n))}
                    className="ds-mueve min-h-12 min-w-16 flex-1 rounded-full border border-borde bg-superficie-hundida px-2 text-base font-semibold whitespace-nowrap tabular-nums sm:px-4 sm:text-lg transition-[transform,background-color] duration-160 ease-presion hover:bg-superficie-hundida active:scale-[0.97] active:duration-0"
                  >
                    {modoEfectivo === 'BOLIVIANOS' ? `${n} Bs` : n}
                  </button>
                ))}
              </div>

              <TecladoNumerico
                onDigito={(d) => escribir((v) => agregarDigito(v, d))}
                onBorrar={() => escribir((v) => v.slice(0, -1))}
                onLimpiar={() => escribir(() => '')}
              />
            </div>
          )}
        </Tarjeta>

        {/* Columna derecha: cliente, pago y resumen con Cobrar */}
        <div className="animate-entrar flex flex-col gap-3" style={{ animationDelay: '80ms' }}>
          {reserva ? (
            <div className="animate-aparecer flex items-center gap-2 rounded-ds-md border-2 border-acento bg-acento-suave px-3 py-2">
              <span className="min-w-0 flex-1 font-semibold">
                Reserva #{reserva.id} · {reserva.cliente}
              </span>
              <Boton variante="fantasma" onClick={() => setReserva(null)}>
                Quitar
              </Boton>
            </div>
          ) : (
            <Boton variante="secundario" onClick={() => setBuscandoReserva(true)} disabled={!caja.enLinea}>
              {caja.enLinea ? 'Entregar una reserva…' : `Entregar una reserva · ${MENSAJES_SYNC.necesitaConexion}`}
            </Boton>
          )}
          <SelectorCliente cliente={cliente} onCambiar={setCliente} />

          <SelectorSegmentado
            etiqueta="Pago"
            tamano="lg"
            valor={metodo}
            onCambiar={(m) => {
              setMetodo(m);
              if (m === 'QR') setRecibido('');
            }}
            opciones={[
              { valor: 'EFECTIVO', texto: <><IconoBilletes /> Efectivo</> },
              { valor: 'QR', texto: <><IconoQr /> QR</> },
            ]}
          />

          {metodo === 'EFECTIVO' && listo && (
            <Tarjeta relleno="sm" className="animate-aparecer flex flex-col gap-2">
              <CampoMonto etiqueta="Recibido (opcional)" valor={recibido} onCambiar={setRecibido} />
              {cambio !== null && (
                <p key={cambio} className={cx('animate-cifra text-xl font-bold tabular-nums', cambio < 0 ? 'text-peligro' : 'text-exito')}>
                  {cambio < 0 ? `Falta ${formatearBs(-cambio)}` : `Cambio: ${formatearBs(cambio)}`}
                </p>
              )}
            </Tarjeta>
          )}

          {/* E9: avisa sin bloquear la venta */}
          {avisos?.faltantes.map((f) => (
            <Aviso key={f.tipoPanId} tipo="aviso">
              Faltan {f.faltan} panes {f.nombre.replace(/^pan\s+/i, '').toLowerCase()} para cubrir las reservas confirmadas de hoy
            </Aviso>
          ))}

          {diaCerrado && caja.catalogo && (
            <MensajeError>El día {formatearFecha(caja.catalogo.fecha)} está cerrado. Pide al admin que lo reabra</MensajeError>
          )}

          {error && (
            <div key={error} className="animate-sacudir">
              <MensajeError>{error}</MensajeError>
            </div>
          )}

          {/* Resumen + Cobrar: barra fija abajo en el celular (solo con venta en curso), tarjeta en PC. Única ayuda en vivo. */}
          <div
            className={cx(
              'fixed inset-x-0 bottom-0 z-20 border-t border-borde bg-superficie/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-ds-lg backdrop-blur',
              'md:static md:z-auto md:rounded-ds-lg md:border md:bg-superficie md:p-4 md:shadow-ds-sm md:backdrop-blur-none',
              // En el celular la barra sube desde abajo al empezar una venta
              ventaEnCurso ? 'animate-subir md:animate-none' : 'hidden md:block',
            )}
          >
            <div className="mx-auto flex w-full max-w-5xl flex-col gap-2" aria-live="polite">
              <h2 className="hidden text-sm font-semibold tracking-wide text-texto-suave uppercase md:block">Resumen</h2>
              {validas.length > 1 &&
                validas.map((l) => (
                  <p key={`${l.tipo.id}-${l.valor}`} className="animate-aparecer flex flex-wrap items-baseline justify-between gap-x-3 text-base">
                    <span className="font-semibold">{nombreCorto(l.tipo.nombre)}</span>
                    <span className="tabular-nums">
                      {l.resultado && textoEntrega(l.resultado)} · {formatearBs(l.resultado?.montoCentavos ?? 0)}
                    </span>
                  </p>
                ))}
              {listo && (
                <p key={totalPanes} className="animate-aparecer text-center text-2xl font-bold text-primario md:text-left" data-prueba="entregar-barra">
                  Entregar: {validas.length > 1 ? `${totalPanes} panes` : <EntregaUna l={validas[0]!} />}
                </p>
              )}
              {hayErrores && (
                <p key={lineas.find((l) => l.error)?.valor} className="animate-sacudir text-center text-lg font-bold text-peligro md:text-left">
                  {lineas.find((l) => l.error)?.error}
                </p>
              )}
              {!listo && !hayErrores && !confirmada && <p className="hidden text-base text-texto-suave md:block">Elige el pan y la cantidad.</p>}

              {/* Confirmación en el lugar: el botón late una vez, pasa a oliva y el ✓ se dibuja */}
              <Boton
                variante={confirmada ? 'exito' : 'primario'}
                tamano="xl"
                anchoCompleto
                disabled={!confirmada && (!listo || crear.isPending || ocupado)}
                onClick={confirmar}
                aria-live="polite"
                className={confirmada ? 'animate-latido' : undefined}
                icono={confirmada || listo ? <IconoCheck key={confirmada ? 'ok' : 'cobrar'} className="h-6 w-6" animado={confirmada !== null} /> : undefined}
              >
                {confirmada ? (
                  'Venta registrada'
                ) : crear.isPending || ocupado ? (
                  'Registrando…'
                ) : listo ? (
                  <span className="overflow-hidden">
                    Cobrar{' '}
                    <span key={totalCentavos} className="inline-block animate-cifra tabular-nums">
                      {formatearBs(totalCentavos)}
                    </span>
                  </span>
                ) : (
                  'Cobrar'
                )}
              </Boton>
            </div>
          </div>
        </div>
      </div>
      {buscandoReserva && (
        <ModalBuscarReserva
          onCerrar={() => setBuscandoReserva(false)}
          onElegir={(r) => {
            setBuscandoReserva(false);
            aplicarReserva(r);
          }}
        />
      )}
    </div>
  );
}

/** Buscar una reserva confirmada de hoy desde el cobro (el cliente llegó sin avisar). */
function ModalBuscarReserva({ onElegir, onCerrar }: { onElegir: (r: ReservaApi) => void; onCerrar: () => void }) {
  const [texto, setTexto] = useState('');
  const lista = useQuery({ queryKey: [...CLAVE_LISTA_RESERVAS, 'confirmadas'], queryFn: () => pedir<ListaReservasCajaApi>('/caja/reservas?vista=confirmadas') });
  const q = texto.trim().toLowerCase();
  const filtradas = (lista.data?.reservas ?? []).filter((r) => r.estado === 'CONFIRMADA' && (!q || r.cliente?.nombre.toLowerCase().includes(q) || (r.cliente?.celular ?? '').includes(q)));
  return (
    <Modal abierto onCerrar={onCerrar} titulo="Entregar una reserva">
      <div className="flex flex-col gap-3">
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre o celular" aria-label="Buscar reserva" className="min-h-12 w-full rounded-ds-md border-2 border-borde-control bg-superficie px-4 text-lg outline-none focus:border-primario" />
        {lista.isPending && <p className="text-texto-suave">Cargando…</p>}
        {lista.data && filtradas.length === 0 && <p className="text-texto-suave">No hay reservas confirmadas de hoy{q ? ' con ese nombre o celular' : ''}.</p>}
        <ul className="flex flex-col gap-2">
          {filtradas.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => onElegir(r)} className="flex min-h-14 w-full flex-col items-start rounded-ds-md border-2 border-borde px-3 py-2 text-left hover:bg-superficie-hundida">
                <span className="font-semibold">
                  {r.cliente?.nombre} · {r.hora}
                </span>
                <span className="text-sm text-texto-suave">{r.lineas.map((l) => `${l.nombre}: ${textoEntregaReserva(l.cantidad, l.panesEntregados)}`).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

/** "115 panes" grande y " (100 + 15 de vendaje)" más pequeño debajo en el celular (mismo texto que textoEntrega). */
function EntregaUna({ l }: { l: LineaPantalla }) {
  const r = l.resultado;
  if (!r) return null;
  const completo = textoEntrega(r);
  const corte = completo.indexOf(' (');
  if (corte < 0) return <>{completo}</>;
  return (
    <>
      {completo.slice(0, corte)}
      <span className="block text-base font-semibold text-texto-suave md:inline md:text-xl">{completo.slice(corte)}</span>
    </>
  );
}

/** Permite partir palabras largas con guion ("Hambur-guesa") en tarjetas angostas. */
function partible(texto: string): string {
  return texto.replace(/[A-Za-zÁÉÍÓÚáéíóúÑñ]{10,}/g, (p) => p.slice(0, 6) + '\u00AD' + p.slice(6));
}

function MensajeError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-ds-md border border-peligro/30 bg-peligro-suave px-4 py-3 text-base font-medium text-peligro">
      {children}
    </p>
  );
}

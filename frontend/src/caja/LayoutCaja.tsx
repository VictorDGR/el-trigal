import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { usarAvisosReservas } from './reservas/usarAvisosReservas';
import { Encabezado } from '../componentes/Encabezado';
import { cx } from '../ui/cx';
import { IconoCaja, IconoCalendario, IconoCarro, IconoLista, IconoPersonas } from '../ui/iconos';
import { CajaLocalProvider } from './local/CajaLocal';
import { IndicadorConexion } from './local/IndicadorConexion';

/** "Vender" agrupa abrir caja, vender y cerrar caja. */
const OPCIONES: { a: string; texto: string; rutas: string[]; icono: ReactNode; contador?: boolean }[] = [
  { a: '/caja', texto: 'Vender', rutas: ['/caja', '/caja/vender', '/caja/cerrar'], icono: <IconoCaja /> },
  { a: '/caja/reservas', texto: 'Reservas', rutas: ['/caja/reservas'], icono: <IconoCalendario />, contador: true },
  { a: '/caja/ventas', texto: 'Mis ventas', rutas: ['/caja/ventas'], icono: <IconoLista /> },
  { a: '/caja/clientes', texto: 'Clientes', rutas: ['/caja/clientes'], icono: <IconoPersonas /> },
  { a: '/caja/carros', texto: 'Carros', rutas: ['/caja/carros'], icono: <IconoCarro /> },
];

type Avisos = ReturnType<typeof usarAvisosReservas>;
const ContextoAvisos = createContext<Avisos | null>(null);
/** Notificaciones de reservas compartidas por la caja (sonido, pendientes, faltantes de E9). */
export function useAvisosReservas(): Avisos | null {
  return useContext(ContextoAvisos);
}

/** Permite que una pantalla oculte la barra inferior del celular (venta en curso, SPEC-008 §6). */
const ContextoNav = createContext<(ocultar: boolean) => void>(() => {});
export function useOcultarNavInferior(ocultar: boolean): void {
  const fijar = useContext(ContextoNav);
  useEffect(() => {
    fijar(ocultar);
    return () => fijar(false);
  }, [ocultar, fijar]);
}

/** SPEC-015: toda la caja comparte el estado local-first (cola, conexión y catálogo guardado). */
export function LayoutCaja() {
  return (
    <CajaLocalProvider>
      <LayoutCajaInterno />
    </CajaLocalProvider>
  );
}

function LayoutCajaInterno() {
  const { pathname } = useLocation();
  const ruta = pathname.replace(/\/$/, '') || '/caja';
  const [ocultarInferior, setOcultarInferior] = useState(false);
  // SPEC-012 §4: notificaciones de reservas en toda la caja (una venta en curso no se interrumpe).
  const avisos = usarAvisosReservas(ocultarInferior);

  const enlaces = (estilo: 'arriba' | 'abajo') =>
    OPCIONES.map((o) => {
      const activo = o.rutas.includes(ruta);
      return (
        <Link
          key={o.a}
          to={o.a}
          aria-current={activo ? 'page' : undefined}
          className={
            estilo === 'abajo'
              ? cx('flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors', activo ? 'text-primario' : 'text-texto-suave')
              : cx('flex min-h-12 items-center gap-2 rounded-ds-md px-4 text-base font-semibold transition-colors', activo ? 'bg-primario text-sobre-primario' : 'text-texto hover:bg-superficie-hundida')
          }
        >
          {estilo === 'abajo' && (
            <span className={cx('relative flex h-8 w-14 items-center justify-center rounded-full transition-colors', activo && 'bg-acento-suave')}>
              {o.icono}
              {o.contador && avisos.pendientes > 0 && (
                <span key={avisos.pendientes} className="animate-pop absolute -top-1 right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-acento px-1 text-xs font-extrabold text-sobre-acento">
                  {avisos.pendientes}
                </span>
              )}
            </span>
          )}
          {o.texto}
          {estilo === 'arriba' && o.contador && avisos.pendientes > 0 && (
            <span key={avisos.pendientes} className="animate-pop flex h-6 min-w-6 items-center justify-center rounded-full bg-acento px-1.5 text-sm font-extrabold text-sobre-acento" aria-label={`${avisos.pendientes} pendientes`}>
              {avisos.pendientes}
            </span>
          )}
        </Link>
      );
    });

  return (
    <ContextoAvisos.Provider value={avisos}>
    <ContextoNav.Provider value={setOcultarInferior}>
      <div className="min-h-dvh">
        <Encabezado />
        {/* Aviso de reserva nueva: arriba, sin tapar el botón Cobrar */}
        {avisos.aviso && (
          <div role="status" className="animate-aparecer fixed inset-x-0 top-16 z-40 flex justify-center px-3">
            <div className="flex w-full max-w-lg items-center gap-3 rounded-ds-lg border border-acento bg-superficie px-4 py-3 shadow-ds-md">
              <IconoCalendario className="h-6 w-6 shrink-0 text-acento-texto" />
              <p className="min-w-0 flex-1 text-base font-semibold">{avisos.aviso.texto}</p>
              <Link to="/caja/reservas" onClick={avisos.cerrarAviso} className="flex min-h-12 items-center rounded-ds-md bg-primario px-4 font-semibold text-sobre-primario">
                Ver
              </Link>
              <button type="button" onClick={avisos.cerrarAviso} aria-label="Cerrar aviso" className="flex h-12 w-10 items-center justify-center text-xl text-texto-suave">
                ×
              </button>
            </div>
          </div>
        )}
        {avisos.necesitaToque && (
          <p className="border-b border-acento/40 bg-acento-suave px-4 py-2 text-center text-sm font-semibold">Toca para activar el sonido de reservas</p>
        )}
        {/* PC: pestañas arriba */}
        <nav className="hidden border-b border-borde bg-superficie md:block" aria-label="Menú de la caja">
          <div className="mx-auto flex max-w-5xl gap-2 px-4 py-2">
            {enlaces('arriba')}
            <IndicadorConexion className="ml-auto self-center" />
          </div>
        </nav>
        <main className={cx('mx-auto flex max-w-5xl flex-col gap-4 px-4 py-4', !ocultarInferior && 'pb-24 md:pb-4')}>
          {/* Celular: el indicador de conexión arriba, siempre visible */}
          <div className="-mb-2 flex justify-end md:hidden">
            <IndicadorConexion />
          </div>
          <Outlet />
        </main>
        {/* Celular: barra inferior fija, oculta mientras hay una venta en curso */}
        {!ocultarInferior && (
          <nav className="animate-subir fixed inset-x-0 bottom-0 z-20 border-t border-borde bg-superficie/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Menú de la caja">
            <div className="mx-auto flex max-w-5xl">{enlaces('abajo')}</div>
          </nav>
        )}
      </div>
    </ContextoNav.Provider>
    </ContextoAvisos.Provider>
  );
}

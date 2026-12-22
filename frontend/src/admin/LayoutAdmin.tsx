import type { ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { ListaEnviosApi, ListaSyncAdminApi, SolicitudAnulacionApi, SolicitudVinculoApi } from '@el-trigal/shared';
import { pedir } from '../api/cliente';
import { Encabezado } from '../componentes/Encabezado';
import { cx } from '../ui/cx';
import { IconoEnviar, IconoCandadoDia, IconoCalendario, IconoTienda, IconoCandado, IconoCarro, IconoCasa, IconoDeshacer, IconoGrafico, IconoLista, IconoPanNormal, IconoPersonas, IconoReloj, IconoSincronizar, IconoUsuario } from '../ui/iconos';
import { CLAVE_SYNC_ADMIN } from './PaginaSincronizacion';
import { CLAVE_PENDIENTES } from './PaginaAnulaciones';
import { CLAVE_VINCULOS_PENDIENTES } from './PortalAdmin';

const OPCIONES: { a: string; texto: string; icono: ReactNode; exacta?: boolean; contador?: 'anulaciones' | 'vinculos' | 'fallidos' | 'rechazos' }[] = [
  { a: '/admin', texto: 'Inicio', icono: <IconoCasa />, exacta: true },
  { a: '/admin/ventas', texto: 'Ventas', icono: <IconoLista /> },
  { a: '/admin/reportes', texto: 'Reportes', icono: <IconoGrafico /> },
  { a: '/admin/cierres', texto: 'Cierres', icono: <IconoCandadoDia /> },
  { a: '/admin/anulaciones', texto: 'Anulaciones', icono: <IconoDeshacer />, contador: 'anulaciones' },
  { a: '/admin/turnos', texto: 'Turnos', icono: <IconoReloj /> },
  { a: '/admin/carros', texto: 'Carros', icono: <IconoCarro /> },
  { a: '/admin/clientes', texto: 'Clientes', icono: <IconoPersonas />, contador: 'vinculos' },
  { a: '/admin/reservas', texto: 'Reservas', icono: <IconoCalendario /> },
  { a: '/admin/panes', texto: 'Panes', icono: <IconoPanNormal className="h-6 w-6" /> },
  { a: '/admin/cajeros', texto: 'Cajeros', icono: <IconoUsuario className="h-6 w-6" /> },
  { a: '/admin/negocio', texto: 'Página del negocio', icono: <IconoTienda /> },
  { a: '/admin/automatizacion', texto: 'Automatización', icono: <IconoEnviar />, contador: 'fallidos' },
  { a: '/admin/sincronizacion', texto: 'Sincronización', icono: <IconoSincronizar className="h-6 w-6" />, contador: 'rechazos' },
  { a: '/admin/cuenta', texto: 'Mi cuenta', icono: <IconoCandado /> },
];

/**
 * Menú del admin (SPEC-008 §5): barra lateral en PC (≥ 1024 px); en celular, menú deslizable de lado.
 * Contadores de anulaciones y de solicitudes del portal pendientes (se actualizan cada 30 s).
 */
export function LayoutAdmin() {
  const pendientes = useQuery({
    queryKey: CLAVE_PENDIENTES,
    queryFn: () => pedir<SolicitudAnulacionApi[]>('/anulaciones?estado=PENDIENTE'),
    refetchInterval: 30_000,
  });
  const vinculos = useQuery({
    queryKey: CLAVE_VINCULOS_PENDIENTES,
    queryFn: () => pedir<SolicitudVinculoApi[]>('/vinculos?estado=PENDIENTE'),
    refetchInterval: 30_000,
  });
  const envios = useQuery({
    queryKey: ['admin', 'envios', 'FALLIDO'],
    queryFn: () => pedir<ListaEnviosApi>('/admin/envios?estado=FALLIDO'),
    refetchInterval: 60_000,
  });
  // SPEC-015: rechazos de la caja sin resolver
  const sync = useQuery({ queryKey: CLAVE_SYNC_ADMIN, queryFn: () => pedir<ListaSyncAdminApi>('/admin/sync/rechazos'), refetchInterval: 60_000 });
  const contadores = { anulaciones: pendientes.data?.length ?? 0, vinculos: vinculos.data?.length ?? 0, fallidos: envios.data?.fallidos ?? 0, rechazos: sync.data?.pendientes ?? 0 };
  const alertaCreditos = envios.data?.alertaCreditos ?? false;

  const enlace = (o: (typeof OPCIONES)[number], lateral: boolean) => (
    <NavLink
      key={o.a}
      to={o.a}
      end={o.exacta}
      className={({ isActive }) =>
        cx(
          'flex min-h-12 shrink-0 items-center gap-3 rounded-ds-md px-3 text-base font-semibold whitespace-nowrap transition-colors duration-150',
          lateral ? 'w-full' : '',
          isActive ? 'bg-primario text-sobre-primario shadow-ds-sm' : 'text-texto hover:bg-superficie-hundida',
        )
      }
    >
      <span className={lateral ? '' : 'hidden sm:inline'}>{o.icono}</span>
      <span className="flex-1">{o.texto}</span>
      {o.contador === 'fallidos' && alertaCreditos && contadores.fallidos === 0 && (
        <span className="h-3 w-3 rounded-full bg-aviso" aria-label="Créditos de Make cerca del límite" title="Créditos de Make cerca del límite" />
      )}
      {o.contador && contadores[o.contador] > 0 && (
        <span key={contadores[o.contador]} className="animate-pop flex h-6 min-w-6 items-center justify-center rounded-full bg-peligro px-1.5 text-sm font-bold text-sobre-primario" aria-label={`${contadores[o.contador]} pendientes`}>
          {contadores[o.contador]}
        </span>
      )}
    </NavLink>
  );

  return (
    <div className="min-h-dvh">
      <Encabezado />
      {/* Celular y tableta: menú deslizable de lado */}
      <nav className="border-b border-borde bg-superficie lg:hidden" aria-label="Menú del administrador">
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 py-2">{OPCIONES.map((o) => enlace(o, false))}</div>
      </nav>
      <div className="mx-auto flex max-w-6xl gap-6 px-4 py-6">
        {/* PC: barra lateral */}
        <nav className="sticky top-20 hidden h-fit w-56 shrink-0 flex-col gap-1 rounded-ds-lg border border-borde bg-superficie p-2 shadow-ds-sm lg:flex" aria-label="Menú del administrador">
          {OPCIONES.map((o) => enlace(o, true))}
        </nav>
        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

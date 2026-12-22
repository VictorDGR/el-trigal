import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { SaludApi } from '@el-trigal/shared';
import { pedir } from '../api/cliente';
import { BotonGoogle } from '../componentes/BotonGoogle';
import { Espiga } from '../componentes/Espiga';
import { SvgGrano, SvgPanHamburguesa, SvgPanNormal } from '../portal/portada/ilustraciones';
import { cx } from '../ui/cx';
import { IconoCandado, IconoReloj } from '../ui/iconos';

/**
 * SPEC-008 Etapa C: piezas del tema "noche" (fondo casi negro con resplandor dorado, vidrio y oro).
 * Solo se usan en /login y /portal/entrar.
 */

/** Logo: espiga dorada + "EL TRIGAL" con serifas (Cinzel) + "Panadería Tradicional · Potosí". */
export function LogoTrigal({ grande = false }: { grande?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <Espiga tono="oro" className={grande ? 'h-20 w-20' : 'h-14 w-14'} />
      <span className={cx('font-marca leading-none font-bold tracking-wide text-oro', grande ? 'text-[2.6rem]' : 'text-3xl')}>EL TRIGAL</span>
      <span className="text-sm text-noche-texto-suave">Panadería Tradicional · Potosí</span>
    </div>
  );
}

/** Panel de vidrio con entrada suave (el retraso escalona los paneles). */
export function PanelVidrio({ children, retrasoMs = 0, className }: { children: ReactNode; retrasoMs?: number; className?: string }) {
  return (
    <section className={cx('vidrio animate-panel rounded-ds-xl p-5 sm:p-7', className)} style={{ animationDelay: `${retrasoMs}ms` }}>
      {children}
    </section>
  );
}

/** Botón principal dorado con brillo que respira. */
export function BotonOro({ className, children, ...resto }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...resto}
      className={cx(
        'brillo-oro ds-mueve flex min-h-14 w-full items-center justify-center gap-2 rounded-ds-lg bg-linear-to-b from-oro to-oro-intenso px-5 text-lg font-bold tracking-wide text-sobre-oro uppercase',
        'transition-[transform,filter] duration-150 ease-presion hover:brightness-105 active:scale-[0.98] active:duration-0',
        'disabled:cursor-not-allowed disabled:from-noche-elevada disabled:to-noche-elevada disabled:text-noche-texto-suave',
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Mensajes legibles en el tema oscuro (errores, bloqueo, avisos de sesión). */
export function MensajeNoche({ tipo, children }: { tipo: 'error' | 'info'; children: ReactNode }) {
  return (
    <p
      role={tipo === 'error' ? 'alert' : 'status'}
      className={cx(
        'animate-aparecer w-full rounded-ds-md border px-4 py-3 text-base font-medium',
        tipo === 'error' ? 'border-noche-peligro/50 bg-noche-peligro-suave text-noche-texto' : 'border-noche-borde bg-noche-elevada/70 text-noche-texto',
      )}
    >
      {tipo === 'error' && <span className="mr-1 font-bold text-noche-peligro">✕</span>}
      {children}
    </p>
  );
}

/** Indicador de conexión con el servidor (GET /api/salud cada 15 s, 5 s de espera). */
export function IndicadorServidor() {
  const salud = useQuery({
    queryKey: ['salud-login'],
    queryFn: () => pedir<SaludApi>('/salud', { conSesion: false, timeoutMs: 5000 }),
    refetchInterval: 15_000,
    retry: false,
  });
  const ok = salud.isSuccess && !salud.isError;
  if (salud.isPending) return null;
  return (
    <span
      role="status"
      className={cx(
        'inline-flex min-h-9 items-center gap-2 rounded-ds-md border px-3 text-sm font-semibold',
        ok ? 'border-noche-exito/40 bg-noche-exito/10 text-noche-exito' : 'border-noche-aviso/40 bg-noche-aviso/10 text-noche-aviso',
      )}
    >
      <span className={cx('h-2 w-2 rounded-full', ok ? 'bg-noche-exito' : 'bg-noche-aviso')} aria-hidden="true" />
      {ok ? 'Servidor conectado' : 'Sin conexión'}
    </span>
  );
}

/** Hora actual de La Paz (hh:mm). */
export function HoraActual() {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="text-lg font-medium text-noche-texto-suave tabular-nums">
      {ahora.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/La_Paz' })}
    </span>
  );
}

/** Barra superior de PC: marca, conexión y hora. */
export function BarraNoche() {
  return (
    <header className="animate-entrar border-b border-noche-borde/60 bg-noche-fondo/40 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-4">
        <Espiga tono="oro" className="h-10 w-10" />
        <div className="min-w-0">
          <p className="font-marca text-lg leading-tight font-bold tracking-wide text-noche-texto">PANADERÍA EL TRIGAL</p>
          <p className="text-sm text-noche-texto-suave">Sistema de Ventas &amp; Control · Potosí</p>
        </div>
        <div className="ml-auto flex items-center gap-5">
          <IndicadorServidor />
          <HoraActual />
        </div>
      </div>
    </header>
  );
}

/** Horno con panes (ilustración propia: sin imágenes de internet). */
export function IlustracionHorno({ className = 'h-52' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cx('relative w-full overflow-hidden rounded-ds-xl border border-oro/15 bg-linear-to-b from-noche-elevada/60 to-noche-fondo', className)}>
      {/* Boca del horno: resplandor ámbar */}
      <div className="absolute inset-x-6 top-4 h-[46%] rounded-ds-lg border border-noche-borde/70 bg-[radial-gradient(70%_80%_at_50%_100%,oklch(62%_0.15_60/0.55),transparent_70%)]" />
      <div className="absolute inset-x-6 top-[30%] h-px bg-noche-borde/70" />
      {/* Mesa */}
      <div className="absolute inset-x-0 bottom-0 h-16 bg-linear-to-t from-pan-oscuro/60 to-transparent" />
      <SvgPanNormal className="absolute bottom-5 left-[6%] w-[34%] drop-shadow-[0_8px_10px_oklch(0%_0_0/0.5)]" />
      <SvgPanHamburguesa className="absolute bottom-3 left-[38%] w-[28%] drop-shadow-[0_8px_10px_oklch(0%_0_0/0.5)]" />
      <SvgPanNormal className="absolute right-[4%] bottom-6 w-[30%] -scale-x-100 drop-shadow-[0_8px_10px_oklch(0%_0_0/0.5)]" />
      <SvgGrano className="absolute right-[30%] bottom-2 w-5 rotate-12 opacity-80" />
      <SvgGrano className="absolute bottom-3 left-[30%] w-4 -rotate-12 opacity-70" />
    </div>
  );
}

/**
 * Entrada de clientes (celular de /login y /portal/entrar): logo, título, tarjeta, Google e ilustración.
 * `disponible`: si el servidor tiene configurado el ingreso con Google.
 */
export function VistaClientes({ disponible, pie }: { disponible: boolean | undefined; pie: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <div className="animate-panel">
        <LogoTrigal grande />
      </div>
      <h1 className="animate-panel text-3xl leading-tight font-bold text-noche-texto" style={{ animationDelay: '60ms' }}>
        Tu pan caliente,
        <br />
        siempre a tiempo
      </h1>
      <div className="vidrio animate-panel w-full rounded-ds-lg p-4 text-left" style={{ animationDelay: '120ms' }}>
        <p className="flex items-center gap-2 text-lg font-bold text-noche-texto">
          <IconoReloj className="h-6 w-6 shrink-0 text-oro" />
          Stock aproximado y reservas
        </p>
        <p className="mt-1 text-base text-noche-texto-suave">Consulta el pan disponible y reserva antes de retirar en mostrador. Sujeto a disponibilidad</p>
      </div>
      <div className="animate-panel flex w-full flex-col gap-2" style={{ animationDelay: '180ms' }}>
        {disponible === undefined ? (
          <span className="h-14 w-full animate-pulse rounded-ds-lg bg-noche-elevada/70" />
        ) : disponible ? (
          <>
            <BotonGoogle volver="portal" tono="noche" texto="Continuar con Google" />
            <p className="text-sm text-noche-texto-suave">
                Inicia sesión para reservar ·{' '}
                <Link to="/privacidad" className="underline underline-offset-4 hover:text-oro">
                  Política de privacidad
                </Link>
              </p>
          </>
        ) : (
          <MensajeNoche tipo="info">El ingreso de clientes aún no está disponible. Vuelve a intentarlo más tarde o consulta en el mostrador.</MensajeNoche>
        )}
      </div>
      <div className="animate-panel w-full" style={{ animationDelay: '240ms' }}>
        <IlustracionHorno />
      </div>
      {pie}
    </div>
  );
}

/** Selector "Clientes | Personal" (pastilla dorada). Clientes siempre va primero. */
export type TipoIngreso = 'clientes' | 'personal';
export function SelectorIngreso({ valor, onCambiar }: { valor: TipoIngreso; onCambiar: (v: TipoIngreso) => void }) {
  return (
    <div role="tablist" aria-label="Tipo de ingreso" className="animate-entrar mx-auto flex rounded-full border border-noche-borde bg-noche-superficie/80 p-1">
      {(
        [
          ['clientes', 'Clientes'],
          ['personal', 'Personal'],
        ] as const
      ).map(([v, texto]) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={valor === v}
          onClick={() => onCambiar(v)}
          className={cx(
            'min-h-12 min-w-32 rounded-full px-5 text-base font-semibold transition-colors duration-200',
            valor === v ? 'bg-linear-to-b from-oro to-oro-intenso text-sobre-oro' : 'text-noche-texto-suave hover:text-noche-texto',
          )}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}

/**
 * Entrada de clientes en PC (pantalla ancha): a la izquierda el mensaje, la tarjeta y Google;
 * a la derecha el horno con panes en un panel de vidrio.
 */
export function VistaClientesPc({ disponible, pie }: { disponible: boolean | undefined; pie: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-10 lg:gap-16">
      <div className="flex flex-col gap-7">
        <div className="animate-panel flex items-center gap-4">
          <Espiga tono="oro" className="h-16 w-16" />
          <div>
            <p className="font-marca text-4xl leading-none font-bold tracking-wide text-oro">EL TRIGAL</p>
            <p className="mt-1 text-base text-noche-texto-suave">Panadería Tradicional · Potosí</p>
          </div>
        </div>
        <h1 className="animate-panel text-5xl leading-[1.08] font-bold text-noche-texto lg:text-6xl" style={{ animationDelay: '60ms' }}>
          Tu pan caliente,
          <br />
          <span className="text-oro">siempre a tiempo</span>
        </h1>
        <div className="vidrio animate-panel rounded-ds-lg p-5" style={{ animationDelay: '120ms' }}>
          <p className="flex items-center gap-2 text-xl font-bold text-noche-texto">
            <IconoReloj className="h-6 w-6 shrink-0 text-oro" />
            Stock aproximado y reservas
          </p>
          <p className="mt-1 text-lg text-noche-texto-suave">Consulta el pan disponible y reserva antes de retirar en mostrador. Sujeto a disponibilidad</p>
        </div>
        <div className="animate-panel flex max-w-md flex-col gap-2" style={{ animationDelay: '180ms' }}>
          {disponible === undefined ? (
            <span className="h-14 w-full animate-pulse rounded-ds-lg bg-noche-elevada/70" />
          ) : disponible ? (
            <>
              <BotonGoogle volver="portal" tono="noche" texto="Continuar con Google" />
              <p className="text-sm text-noche-texto-suave">
                Inicia sesión para reservar ·{' '}
                <Link to="/privacidad" className="underline underline-offset-4 hover:text-oro">
                  Política de privacidad
                </Link>
              </p>
            </>
          ) : (
            <MensajeNoche tipo="info">El ingreso de clientes aún no está disponible. Vuelve a intentarlo más tarde o consulta en el mostrador.</MensajeNoche>
          )}
        </div>
        <div className="animate-panel -ml-3" style={{ animationDelay: '220ms' }}>
          {pie}
        </div>
      </div>
      <div className="vidrio animate-panel rounded-ds-xl p-4" style={{ animationDelay: '150ms' }}>
        <IlustracionHorno className="h-[26rem] lg:h-[30rem]" />
      </div>
    </div>
  );
}

/** Enlace del pie con candado ("Personal / Acceso con PIN"). */
export function EnlaceCandado({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-12 items-center gap-2 rounded-ds-md px-3 text-base font-semibold text-noche-texto-suave transition-colors hover:text-oro">
      <IconoCandado className="h-5 w-5" />
      {children}
    </button>
  );
}

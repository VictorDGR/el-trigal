import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { UsuarioYo } from '@el-trigal/shared';
import { Aviso } from '../componentes/Aviso';
import { Espiga } from '../componentes/Espiga';
import { useSesion } from '../sesion/SesionProvider';
import { clasesBoton } from '../ui/Boton';
import { Skeleton } from '../ui/Skeleton';
import { destinoTrasGoogle, leerFragmento, mensajeErrorGoogle, urlIngresoGoogle, type DestinoGoogle } from './google';

/**
 * /auth/google (SPEC-009 §5): recibe el resultado del ingreso con Google en el fragmento (#),
 * lo borra del historial y entra, o muestra el error con "Volver a intentar".
 */
export function PaginaGoogle() {
  const { entrar } = useSesion();
  const navegar = useNavigate();
  const procesado = useRef(false);
  const [error, setError] = useState<{ mensaje: string; volver: DestinoGoogle } | null>(null);

  useEffect(() => {
    if (procesado.current) return; // StrictMode ejecuta el efecto dos veces en desarrollo
    procesado.current = true;
    const fragmento = leerFragmento(window.location.hash);
    window.history.replaceState(null, '', window.location.pathname); // el token no queda en el historial

    if (!fragmento.token) {
      setError({ mensaje: mensajeErrorGoogle(fragmento.error ?? ''), volver: fragmento.volver });
      return;
    }
    const token = fragmento.token;
    fetch('/api/auth/yo', { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        const datos = (await r.json().catch(() => null)) as (UsuarioYo & { message?: string }) | null;
        if (!r.ok || !datos) throw new Error(datos?.message ?? 'No se pudo entrar con Google. Inténtalo de nuevo.');
        entrar({ token, usuario: datos });
        navegar(destinoTrasGoogle(datos), { replace: true });
      })
      .catch((e: unknown) => {
        const mensaje = e instanceof TypeError ? 'No hay conexión con el servidor. Revisa la red e intenta de nuevo.' : e instanceof Error ? e.message : 'No se pudo entrar con Google.';
        setError({ mensaje, volver: fragmento.volver });
      });
  }, [entrar, navegar]);

  return (
    <main className="flex min-h-dvh flex-col items-center bg-[radial-gradient(ellipse_at_top,var(--color-acento-suave),transparent_60%)] px-4 py-12">
      <div className="flex w-full max-w-md flex-col items-center gap-5">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-acento-suave shadow-ds-sm">
          <Espiga className="h-10 w-10" />
        </span>
        {error ? (
          <div className="animate-entrar flex w-full flex-col gap-4 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-md">
            <Aviso tipo="error">{error.mensaje}</Aviso>
            <a href={urlIngresoGoogle(error.volver)} className={clasesBoton({ tamano: 'lg', ancho: 'completo' })}>
              Volver a intentar
            </a>
            <Link to={error.volver === 'admin' ? '/login' : '/portal/entrar'} className={clasesBoton({ variante: 'secundario', tamano: 'lg', ancho: 'completo' })}>
              Volver
            </Link>
          </div>
        ) : (
          <div className="flex w-full flex-col gap-3" aria-busy="true" aria-label="Entrando con Google">
            <p className="text-center text-lg text-texto-suave">Entrando con Google…</p>
            <Skeleton className="h-14 rounded-ds-md" />
            <Skeleton className="h-14 rounded-ds-md" />
          </div>
        )}
      </div>
    </main>
  );
}

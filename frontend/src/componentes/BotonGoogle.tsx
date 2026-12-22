import { useQuery } from '@tanstack/react-query';
import { pedir } from '../api/cliente';
import { googleSoloDesdePc, urlIngresoGoogle, type DestinoGoogle } from '../login/google';
import { cx } from '../ui/cx';

/** ¿Está configurado el ingreso con Google en el servidor? (GET /api/auth/google/estado) */
export function useGoogleDisponible(): boolean | undefined {
  const estado = useQuery({
    queryKey: ['google-estado'],
    queryFn: () => pedir<{ disponible: boolean }>('/auth/google/estado', { conSesion: false }),
    staleTime: 60_000,
  });
  return estado.data?.disponible;
}

/** Logo "G" de Google (colores oficiales, según sus reglas de marca para botones de ingreso). */
function LogoGoogle() {
  return (
    <svg viewBox="0 0 48 48" className="h-6 w-6 shrink-0" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/**
 * Botón "Entrar con Google" (SPEC-009 §5): blanco con borde y la "G", 56 px, ancho completo.
 * Desde el celular por IP de la red local muestra el aviso de que solo funciona desde la PC.
 */
export function BotonGoogle({ volver, texto = 'Entrar con Google', tono = 'claro' }: { volver: DestinoGoogle; texto?: string; tono?: 'claro' | 'noche' }) {
  const noche = tono === 'noche';
  if (googleSoloDesdePc()) {
    return (
      <p role="status" className={noche ? 'rounded-ds-md border border-noche-borde bg-noche-elevada/70 px-4 py-3 text-center text-base text-noche-texto-suave' : 'rounded-ds-md border border-borde bg-superficie-hundida px-4 py-3 text-center text-base text-texto-suave'}>
        Entrar con Google: disponible solo desde la PC mientras el sistema está en la red local.
      </p>
    );
  }
  return (
    <a
      href={urlIngresoGoogle(volver)}
      className={cx(
        noche
          ? // Etapa C: vidrio oscuro con borde y brillo dorado que respira
            'brillo-oro ds-mueve flex min-h-14 w-full items-center justify-center gap-3 rounded-ds-lg border-2 border-oro/80 bg-noche-elevada/80 px-4 text-lg font-semibold text-noche-texto transition-[transform,border-color,background-color] duration-150 ease-presion hover:border-oro hover:bg-noche-elevada active:scale-[0.98] active:duration-0'
          : 'ds-mueve flex min-h-14 w-full items-center justify-center gap-3 rounded-ds-md border-2 border-borde-control bg-superficie px-4 text-lg font-semibold text-texto shadow-ds-sm transition-[transform,box-shadow,border-color] duration-150 ease-presion hover:border-primario hover:shadow-ds-md active:scale-[0.98] active:duration-0',
      )}
    >
      <LogoGoogle />
      {texto}
    </a>
  );
}

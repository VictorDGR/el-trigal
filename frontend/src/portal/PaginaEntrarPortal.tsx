import { Link, Navigate } from 'react-router';
import { useGoogleDisponible } from '../componentes/BotonGoogle';
import { BarraNoche, MensajeNoche, VistaClientes, VistaClientesPc } from '../login/noche';
import { usarMedia } from './portada/usarMedia';
import { IconoCandado } from '../ui/iconos';
import { inicioDe, useSesion } from '../sesion/SesionProvider';

/**
 * /portal/entrar (SPEC-009 §5, P5): entrada propia de los clientes, sin la lista de cajeros.
 * SPEC-008 Etapa C: tema noche. Celular: una columna; PC (≥ 768 px): pantalla ancha.
 */
export function PaginaEntrarPortal() {
  const { usuario, aviso } = useSesion();
  const disponible = useGoogleDisponible();
  const esPc = usarMedia('(min-width: 768px)');
  if (usuario) return <Navigate to={inicioDe(usuario.rol)} replace />;

  const pie = (
    <Link to="/login" className="inline-flex min-h-12 items-center gap-2 rounded-ds-md px-3 text-base font-semibold text-noche-texto-suave transition-colors hover:text-oro">
      <IconoCandado className="h-5 w-5" />
      Personal / Acceso con PIN
    </Link>
  );

  return (
    <main className="fondo-noche min-h-dvh overflow-x-hidden">
      {esPc ? (
        <div className="flex min-h-dvh flex-col">
          <BarraNoche />
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-6 px-6 py-10">
            {aviso && <MensajeNoche tipo="info">{aviso}</MensajeNoche>}
            <VistaClientesPc disponible={disponible} pie={pie} />
          </div>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 pt-10 pb-8">
          {aviso && <MensajeNoche tipo="info">{aviso}</MensajeNoche>}
          <VistaClientes disponible={disponible} pie={pie} />
        </div>
      )}
    </main>
  );
}

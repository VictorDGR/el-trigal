import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { MiPerfilApi } from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { useSesion } from '../sesion/SesionProvider';
import { Skeleton } from '../ui/Skeleton';
import { FormPerfil } from './FormPerfil';

export const CLAVE_MI_PERFIL = ['portal', 'perfil'] as const;

/** /portal/bienvenida (SPEC-009 §5): primer ingreso, completa nombre, celular y tienda. */
export function PaginaBienvenida() {
  const { refrescar } = useSesion();
  const navegar = useNavigate();
  const perfil = useQuery({ queryKey: CLAVE_MI_PERFIL, queryFn: () => pedir<MiPerfilApi>('/portal/perfil') });

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-4">
      <div className="animate-entrar">
        <h1 className="text-3xl font-bold">¡Bienvenido!</h1>
        <p className="text-lg text-texto-suave">Completa tus datos para usar el portal.</p>
      </div>
      <div className="animate-entrar rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-md" style={{ animationDelay: '60ms' }}>
        {perfil.isPending && (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-12 rounded-ds-md" />
            <Skeleton className="h-12 rounded-ds-md" />
            <Skeleton className="h-12 rounded-ds-md" />
          </div>
        )}
        {perfil.isError && <Aviso tipo="error">{mensajeDeError(perfil.error)}</Aviso>}
        {perfil.data && (
          <FormPerfil
            inicial={perfil.data.perfil ?? { nombre: perfil.data.nombreGoogle, celular: '', nombreTienda: '' }}
            conVinculo={perfil.data.vinculo.estado === 'SIN_CLIENTE'}
            textoBoton="Guardar y continuar"
            onListo={async () => {
              await refrescar();
              navegar('/portal', { replace: true });
            }}
          />
        )}
      </div>
    </section>
  );
}

import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import type { Rol } from '@el-trigal/shared';
import { inicioDe, useSesion } from '../sesion/SesionProvider';
import { esDispositivoPersonal } from '../sesion/almacen';
import { PaginaPortada } from '../portal/portada/PaginaPortada';

/** Sin sesión → /login. Con otro rol → a su propia pantalla de inicio. */
export function RequiereRol({ rol, children }: { rol: Rol; children: ReactNode }) {
  const { usuario } = useSesion();
  if (!usuario) return <Navigate to="/login" replace />;
  if (usuario.rol !== rol) return <Navigate to={inicioDe(usuario.rol)} replace />;
  return <>{children}</>;
}

/**
 * Portal del cliente (SPEC-009 §5): sin sesión → /portal/entrar; otro rol → su inicio;
 * perfil incompleto → /portal/bienvenida.
 */
export function RequiereCliente({ children }: { children: ReactNode }) {
  const { usuario } = useSesion();
  const { pathname } = useLocation();
  if (!usuario) return <Navigate to="/portal/entrar" replace />;
  if (usuario.rol !== 'CLIENTE') return <Navigate to={inicioDe(usuario.rol)} replace />;
  if (usuario.perfilCompleto === false && pathname !== '/portal/bienvenida') return <Navigate to="/portal/bienvenida" replace />;
  return <>{children}</>;
}

/** Ruta desconocida: manda a donde corresponda. */
export function RedirigirAlInicio() {
  const { usuario } = useSesion();
  return <Navigate to={usuario ? inicioDe(usuario.rol) : '/'} replace />;
}

/**
 * Raíz "/" (SPEC-010 P1): portada pública. Cajero o admin con sesión → su panel.
 * En un dispositivo de la tienda sin sesión → /login (§6.5).
 */
export function Raiz() {
  const { usuario } = useSesion();
  if (usuario && usuario.rol !== 'CLIENTE') return <Navigate to={inicioDe(usuario.rol)} replace />;
  if (!usuario && esDispositivoPersonal()) return <Navigate to="/login" replace />;
  return <PaginaPortada />;
}

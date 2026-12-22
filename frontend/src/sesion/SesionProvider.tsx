import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { RespuestaLogin, UsuarioSesion, UsuarioYo } from '@el-trigal/shared';
import { pedir, registrarSesionInvalida } from '../api/cliente';
import { borrarSesion, guardarSesion, marcarDispositivoPersonal, obtenerToken, obtenerUsuarioGuardado } from './almacen';
import { expiracionMs, tokenVigente } from './jwt';

interface Sesion {
  /** Incluye los datos extra de /auth/yo (SPEC-009): googleVinculado (admin) y perfilCompleto (cliente). */
  usuario: UsuarioYo | null;
  entrar: (respuesta: RespuestaLogin) => void;
  /** Vuelve a pedir /auth/yo (p. ej. después de guardar el perfil del portal). */
  refrescar: () => Promise<void>;
  salir: (aviso?: string) => void;
  /** Mensaje para mostrar en el login (sesión vencida, usuario desactivado…). */
  aviso: string | null;
  limpiarAviso: () => void;
}

const ContextoSesion = createContext<Sesion | null>(null);

function usuarioInicial(): UsuarioYo | null {
  const token = obtenerToken();
  if (!token || !tokenVigente(token)) {
    borrarSesion();
    return null;
  }
  return obtenerUsuarioGuardado();
}

export function SesionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [usuario, setUsuario] = useState<UsuarioYo | null>(usuarioInicial);
  const [aviso, setAviso] = useState<string | null>(null);

  const salir = useCallback(
    (mensaje?: string) => {
      borrarSesion();
      queryClient.clear();
      setUsuario(null);
      setAviso(mensaje ?? null);
    },
    [queryClient],
  );

  const entrar = useCallback((r: RespuestaLogin) => {
    guardarSesion(r.token, r.usuario);
    // Cajero o admin: este dispositivo es de la tienda (en "/" sin sesión irá a /login).
    if (r.usuario.rol !== 'CLIENTE') marcarDispositivoPersonal();
    setAviso(null);
    setUsuario(r.usuario);
  }, []);

  const refrescar = useCallback(async () => {
    const token = obtenerToken();
    if (!token) return;
    const u = await pedir<UsuarioYo>('/auth/yo');
    guardarSesion(token, u);
    setUsuario(u);
  }, []);

  // 401 en cualquier petición con token → volver al login con el mensaje del servidor.
  useEffect(() => registrarSesionInvalida((mensaje) => salir(mensaje)), [salir]);

  // Al expirar el token, volver al login.
  useEffect(() => {
    const token = obtenerToken();
    const exp = token ? expiracionMs(token) : null;
    if (!usuario || exp === null) return;
    const espera = Math.min(exp - Date.now(), 2 ** 31 - 1);
    const id = window.setTimeout(() => salir('Tu sesión expiró. Vuelve a entrar.'), Math.max(espera, 0));
    return () => window.clearTimeout(id);
  }, [usuario, salir]);

  // Al abrir la app con sesión guardada, confirmar con el servidor (usuario activo, nombre actualizado).
  useEffect(() => {
    if (!obtenerToken()) return;
    pedir<UsuarioYo>('/auth/yo')
      .then((u) => {
        const token = obtenerToken();
        if (token) guardarSesion(token, u);
        setUsuario(u);
      })
      .catch(() => {
        /* un 401 ya lo maneja registrarSesionInvalida; sin red se conserva la sesión guardada */
      });
  }, []);

  const valor = useMemo<Sesion>(
    () => ({ usuario, entrar, refrescar, salir, aviso, limpiarAviso: () => setAviso(null) }),
    [usuario, entrar, refrescar, salir, aviso],
  );
  return <ContextoSesion.Provider value={valor}>{children}</ContextoSesion.Provider>;
}

export function useSesion(): Sesion {
  const s = useContext(ContextoSesion);
  if (!s) throw new Error('useSesion debe usarse dentro de SesionProvider');
  return s;
}

export function inicioDe(rol: UsuarioSesion['rol']): string {
  if (rol === 'ADMIN') return '/admin';
  if (rol === 'CLIENTE') return '/portal';
  return '/caja';
}

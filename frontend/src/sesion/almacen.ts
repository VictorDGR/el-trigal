import type { UsuarioSesion } from '@el-trigal/shared';

/** Token en memoria + localStorage (SPEC-002). */
const CLAVE_TOKEN = 'el-trigal.token';
const CLAVE_USUARIO = 'el-trigal.usuario';

let tokenEnMemoria: string | null = leer(CLAVE_TOKEN);

function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

export function obtenerToken(): string | null {
  return tokenEnMemoria;
}

export function obtenerUsuarioGuardado(): UsuarioSesion | null {
  const texto = leer(CLAVE_USUARIO);
  if (!texto) return null;
  try {
    return JSON.parse(texto) as UsuarioSesion;
  } catch {
    return null;
  }
}

export function guardarSesion(token: string, usuario: UsuarioSesion): void {
  tokenEnMemoria = token;
  localStorage.setItem(CLAVE_TOKEN, token);
  localStorage.setItem(CLAVE_USUARIO, JSON.stringify(usuario));
}

export function borrarSesion(): void {
  tokenEnMemoria = null;
  localStorage.removeItem(CLAVE_TOKEN);
  localStorage.removeItem(CLAVE_USUARIO);
}

/**
 * SPEC-010 §6.5: marca de "dispositivo del personal" (solo en este navegador; el servidor no guarda nada).
 * En un dispositivo marcado, la raíz "/" sin sesión lleva a /login en lugar de la portada.
 */
const CLAVE_DISPOSITIVO = 'el-trigal.dispositivo';

export function marcarDispositivoPersonal(): void {
  try {
    localStorage.setItem(CLAVE_DISPOSITIVO, 'personal');
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}

export function esDispositivoPersonal(): boolean {
  return leer(CLAVE_DISPOSITIVO) === 'personal';
}

export function olvidarDispositivoPersonal(): void {
  try {
    localStorage.removeItem(CLAVE_DISPOSITIVO);
  } catch {
    /* nada */
  }
}

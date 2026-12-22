import type { CodigoErrorGoogle, UsuarioYo } from '@el-trigal/shared';
import { ERRORES_GOOGLE } from '@el-trigal/shared';

/** Utilidades del ingreso con Google (SPEC-009). Sin dependencias de React para poder probarlas. */

export type DestinoGoogle = 'portal' | 'admin';

/** Dirección que inicia el ingreso: es una navegación completa (el backend redirige a Google). */
export function urlIngresoGoogle(volver: DestinoGoogle): string {
  return `/api/auth/google?volver=${volver}`;
}

/**
 * Google no acepta volver a una IP de la red local por http (SPEC-009 §7): en local el ingreso
 * con Google solo funciona desde la PC (localhost) o con https.
 */
export function googleSoloDesdePc(ubicacion: { protocol: string; hostname: string } = window.location): boolean {
  if (ubicacion.protocol === 'https:') return false;
  return !['localhost', '127.0.0.1', '[::1]'].includes(ubicacion.hostname);
}

export interface Fragmento {
  token?: string;
  error?: string;
  volver: DestinoGoogle;
}

/** Lee el fragmento (#token=… o #error=…&volver=…) que deja el backend tras el callback. */
export function leerFragmento(hash: string): Fragmento {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const volver = p.get('volver') === 'admin' ? 'admin' : 'portal';
  return { token: p.get('token') ?? undefined, error: p.get('error') ?? undefined, volver };
}

export function mensajeErrorGoogle(codigo: string): string {
  return codigo in ERRORES_GOOGLE ? ERRORES_GOOGLE[codigo as CodigoErrorGoogle] : 'No se pudo entrar con Google. Inténtalo de nuevo.';
}

/** Adónde ir después de entrar con Google. */
export function destinoTrasGoogle(u: Pick<UsuarioYo, 'rol' | 'perfilCompleto'>): string {
  if (u.rol === 'ADMIN') return '/admin';
  if (u.rol === 'CLIENTE') return u.perfilCompleto ? '/portal' : '/portal/bienvenida';
  return '/caja';
}

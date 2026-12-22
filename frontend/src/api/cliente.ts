import { obtenerToken } from '../sesion/almacen';

export class ErrorApi extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Cuerpo completo de la respuesta de error (p. ej. el cliente existente en un 409). */
    readonly datos: unknown = null,
  ) {
    super(message);
    this.name = 'ErrorApi';
  }
}

type ManejadorSesionInvalida = (mensaje: string) => void;
let alSesionInvalida: ManejadorSesionInvalida = () => {};

/** La sesión registra aquí qué hacer cuando el servidor rechaza el token (401). */
export function registrarSesionInvalida(manejador: ManejadorSesionInvalida): void {
  alSesionInvalida = manejador;
}

interface Opciones {
  metodo?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  cuerpo?: unknown;
  /** false en las pantallas de login: sus 401 son "PIN/contraseña incorrectos", no sesión inválida. */
  conSesion?: boolean;
  /** true si el componente maneja él mismo un 401 de credenciales (p. ej. contraseña actual incorrecta). */
  manejar401Aqui?: boolean;
  /** SPEC-015 §6: sin respuesta en este tiempo → se trata como “sin conexión” (status 0). */
  timeoutMs?: number;
}

export async function pedir<T>(ruta: string, opciones: Opciones = {}): Promise<T> {
  const { metodo = 'GET', cuerpo, conSesion = true, manejar401Aqui = false, timeoutMs } = opciones;
  const token = conSesion ? obtenerToken() : null;

  const cabeceras: Record<string, string> = {};
  if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
  if (token) cabeceras['Authorization'] = `Bearer ${token}`;

  let respuesta: Response;
  const corte = timeoutMs ? new AbortController() : null;
  const reloj = corte ? setTimeout(() => corte.abort(), timeoutMs) : null;
  try {
    respuesta = await fetch(`/api${ruta}`, {
      method: metodo,
      headers: cabeceras,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      signal: corte?.signal,
    });
  } catch {
    throw new ErrorApi(0, 'No hay conexión con el servidor. Revisa la red e intenta de nuevo.');
  } finally {
    if (reloj) clearTimeout(reloj);
  }

  const datos: unknown = await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    const mensaje =
      (datos as { message?: unknown } | null)?.message && typeof (datos as { message: unknown }).message === 'string'
        ? (datos as { message: string }).message
        : 'Ocurrió un error. Intenta de nuevo.';
    if (respuesta.status === 401 && token && !manejar401Aqui) alSesionInvalida(mensaje);
    throw new ErrorApi(respuesta.status, mensaje, datos);
  }
  return datos as T;
}

export function mensajeDeError(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocurrió un error. Intenta de nuevo.';
}

/** Descarga un archivo (PDF/Excel) enviando el token y lo guarda con su nombre. */
export async function descargar(ruta: string, nombreArchivo: string): Promise<void> {
  const token = obtenerToken();
  let respuesta: Response;
  try {
    respuesta = await fetch(`/api${ruta}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new ErrorApi(0, 'No hay conexión con el servidor. Revisa la red e intenta de nuevo.');
  }
  if (!respuesta.ok) {
    const datos = (await respuesta.json().catch(() => null)) as { message?: string } | null;
    const mensaje = datos?.message ?? 'No se pudo descargar el archivo.';
    if (respuesta.status === 401 && token) alSesionInvalida(mensaje);
    throw new ErrorApi(respuesta.status, mensaje, datos);
  }
  const url = URL.createObjectURL(await respuesta.blob());
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombreArchivo;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Sube bytes (p. ej. una foto ya optimizada) con el token. Respuesta JSON como `pedir`. */
export async function enviarBinario<T>(ruta: string, cuerpo: Blob): Promise<T> {
  const token = obtenerToken();
  let respuesta: Response;
  try {
    respuesta = await fetch(`/api${ruta}`, {
      method: 'POST',
      headers: { 'Content-Type': cuerpo.type, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: cuerpo,
    });
  } catch {
    throw new ErrorApi(0, 'No hay conexión con el servidor. Revisa la red e intenta de nuevo.');
  }
  const datos: unknown = await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    const m = (datos as { message?: unknown } | null)?.message;
    const mensaje = typeof m === 'string' ? m : 'Ocurrió un error. Intenta de nuevo.';
    if (respuesta.status === 401 && token) alSesionInvalida(mensaje);
    throw new ErrorApi(respuesta.status, mensaje, datos);
  }
  return datos as T;
}

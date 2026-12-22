/** Cookie del ingreso con Google: guarda el nonce entre el inicio y el callback (SPEC-009 §4.1). */
export const COOKIE_OAUTH = 'trigal_oauth';
export const RUTA_COOKIE_OAUTH = '/api/auth/google';
export const DURACION_ESTADO_SEGUNDOS = 600;

/** Lee una cookie del encabezado Cookie (sin cookie-parser). */
export function leerCookie(encabezado: string | string[] | undefined, nombre: string): string | undefined {
  const texto = Array.isArray(encabezado) ? encabezado.join('; ') : encabezado;
  if (!texto) return undefined;
  for (const parte of texto.split(';')) {
    const i = parte.indexOf('=');
    if (i < 0) continue;
    if (parte.slice(0, i).trim() === nombre) {
      try {
        return decodeURIComponent(parte.slice(i + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** Valor del encabezado Set-Cookie. maxAge 0 la borra. */
export function cookieOauth(valor: string, maxAge: number, segura: boolean): string {
  const partes = [
    `${COOKIE_OAUTH}=${encodeURIComponent(valor)}`,
    `Path=${RUTA_COOKIE_OAUTH}`,
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (segura) partes.push('Secure');
  return partes.join('; ');
}

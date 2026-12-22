/** Lee la expiración (`exp`, en ms) de un JWT sin verificarlo. El backend es quien lo valida. */
export function expiracionMs(token: string): number | null {
  const parte = token.split('.')[1];
  if (!parte) return null;
  try {
    const base64 = parte.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(parte.length / 4) * 4, '=');
    const datos: unknown = JSON.parse(atob(base64));
    const exp = (datos as { exp?: unknown }).exp;
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export function tokenVigente(token: string, ahora: number = Date.now()): boolean {
  const exp = expiracionMs(token);
  return exp !== null && exp > ahora;
}

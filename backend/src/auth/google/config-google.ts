/**
 * Configuración del ingreso con Google (SPEC-009 §2). Se lee del entorno en cada uso:
 * no se guarda nada en memoria entre peticiones (Enmienda 1, E2).
 */
export interface ConfigGoogle {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  urlFrontend: string;
}

/** Devuelve la configuración solo si están las 4 variables; si falta alguna, Google queda apagado. */
export function leerConfigGoogle(): ConfigGoogle | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() ?? '';
  const urlFrontend = (process.env.URL_FRONTEND?.trim() ?? '').replace(/\/+$/, '');
  if (!clientId || !clientSecret || !redirectUri || !urlFrontend) return null;
  return { clientId, clientSecret, redirectUri, urlFrontend };
}

/** Correos de ADMIN_EMAILS: separados por comas, sin espacios y en minúsculas. */
export function correosAdmin(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((c) => c.trim().toLowerCase())
    .filter((c) => c.length > 0);
}

export function esCorreoAdmin(correo: string | null | undefined): boolean {
  return !!correo && correosAdmin().includes(correo.trim().toLowerCase());
}

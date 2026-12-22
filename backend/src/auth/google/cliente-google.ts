import { Injectable } from '@nestjs/common';
import type { ConfigGoogle } from './config-google';

export const URL_AUTORIZACION_GOOGLE = 'https://accounts.google.com/o/oauth2/v2/auth';
const URL_TOKEN_GOOGLE = 'https://oauth2.googleapis.com/token';
const ESPERA_MAXIMA_MS = 10_000;

/** Datos del id_token de Google que usa el sistema. */
export interface DatosIdToken {
  iss?: string;
  aud?: string;
  exp?: number;
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  nonce?: string;
}

/** Error al hablar con Google (red, respuesta no válida). */
export class ErrorGoogle extends Error {}

/**
 * Habla con Google: cambia el código de autorización por el id_token (fetch nativo, sin librerías).
 * En las pruebas se reemplaza por un falso, sin red (SPEC-009 §10).
 */
@Injectable()
export class ClienteGoogle {
  async intercambiarCodigo(config: ConfigGoogle, codigo: string): Promise<DatosIdToken> {
    let respuesta: Response;
    try {
      respuesta = await fetch(URL_TOKEN_GOOGLE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: codigo,
          client_id: config.clientId,
          client_secret: config.clientSecret,
          redirect_uri: config.redirectUri,
          grant_type: 'authorization_code',
        }),
        signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
      });
    } catch {
      throw new ErrorGoogle('Sin respuesta de Google');
    }
    if (!respuesta.ok) throw new ErrorGoogle(`Google respondió ${respuesta.status}`);
    const cuerpo = (await respuesta.json()) as { id_token?: unknown };
    if (typeof cuerpo.id_token !== 'string') throw new ErrorGoogle('Google no envió id_token');
    // El id_token llega directo de Google por HTTPS: OpenID Connect permite no verificar su firma
    // en este caso (Core §3.1.3.7). Las afirmaciones se validan en GoogleAuthService.
    return decodificarJwt(cuerpo.id_token);
  }
}

/** Lee la parte de datos de un JWT (sin verificar firma). */
export function decodificarJwt(jwt: string): DatosIdToken {
  const parte = jwt.split('.')[1];
  if (!parte) throw new ErrorGoogle('id_token mal formado');
  try {
    return JSON.parse(Buffer.from(parte, 'base64url').toString('utf8')) as DatosIdToken;
  } catch {
    throw new ErrorGoogle('id_token mal formado');
  }
}

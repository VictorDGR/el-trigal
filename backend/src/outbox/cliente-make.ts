import { Injectable } from '@nestjs/common';

export interface ResultadoEnvio {
  ok: boolean;
  status: number | null;
  error: string | null;
  /** Cuerpo de la respuesta (en RESPUESTA_DIRECTA trae el análisis de la IA, SPEC-014 §5). */
  cuerpo?: string;
}

export const ESPERA_MS = 10_000;

/** POST al webhook de Make (SPEC-013 §4). En las pruebas se reemplaza por un falso, sin red. */
@Injectable()
export class ClienteMake {
  async enviar(url: string, secreto: string, clave: string, cuerpo: unknown, esperaMs = ESPERA_MS): Promise<ResultadoEnvio> {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': clave, 'X-Trigal-Secret': secreto },
        body: JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(esperaMs),
      });
      const texto = await r.text().catch(() => '');
      return r.ok ? { ok: true, status: r.status, error: null, cuerpo: texto } : { ok: false, status: r.status, error: `Make respondió ${r.status}` };
    } catch (e) {
      const tiempo = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
      return { ok: false, status: null, error: tiempo ? `Make no respondió en ${Math.round(esperaMs / 1000)} s` : 'Sin conexión con Make' };
    }
  }
}

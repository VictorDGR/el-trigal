import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { ErrorValidacion } from './validar-con.pipe';

/**
 * Todas las respuestas de error tienen la forma { statusCode, message } con mensaje en español.
 * Nunca se envían stack traces al cliente (Constitución §5.4).
 */
@Catch()
export class FiltroErrores implements ExceptionFilter {
  private readonly logger = new Logger('Errores');

  catch(error: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (error instanceof HttpException) {
      const status = error.getStatus();
      // 400 que no viene de nuestra validación (p. ej. JSON mal formado): sin detalles internos en inglés.
      if (status === HttpStatus.BAD_REQUEST && !(error instanceof ErrorValidacion)) {
        res.status(status).json({ statusCode: status, message: 'Datos inválidos' });
        return;
      }
      res.status(status).json({ statusCode: status, message: this.mensajeDe(error, status), ...this.datosExtra(error) });
      return;
    }


    this.logger.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Ocurrió un error inesperado. Intenta de nuevo.',
    });
  }

  /** Datos adicionales que una excepción propia quiera enviar (ej. el cliente existente en un 409). */
  private datosExtra(error: HttpException): Record<string, unknown> {
    const cuerpo = error.getResponse();
    if (typeof cuerpo !== 'object' || cuerpo === null) return {};
    const { message: _m, error: _e, statusCode: _s, ...resto } = cuerpo as Record<string, unknown>;
    return resto;
  }

  private mensajeDe(error: HttpException, status: number): string {
    const cuerpo = error.getResponse();
    let mensaje = typeof cuerpo === 'string' ? cuerpo : (cuerpo as { message?: unknown }).message;
    if (Array.isArray(mensaje)) mensaje = mensaje[0];
    if (status === HttpStatus.NOT_FOUND && typeof mensaje === 'string' && mensaje.startsWith('Cannot ')) {
      return 'Ruta no encontrada';
    }
    return typeof mensaje === 'string' && mensaje.length > 0 ? mensaje : 'Ocurrió un error';
  }
}

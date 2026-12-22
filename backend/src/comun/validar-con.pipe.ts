import { BadRequestException, PipeTransform } from '@nestjs/common';

/** Forma mínima de un esquema Zod (evita depender de zod directamente en el backend). */
interface EsquemaValidable<T> {
  safeParse(valor: unknown):
    | { success: true; data: T }
    | { success: false; error: { issues: ReadonlyArray<{ message: string }> } };
}

/** 400 con mensaje propio en español (lo distingue el filtro de errores). */
export class ErrorValidacion extends BadRequestException {}

/** Valida el cuerpo con un esquema de /shared. Responde 400 con el primer mensaje en español. */
export class ValidarCon<T> implements PipeTransform<unknown, T> {
  constructor(private readonly esquema: EsquemaValidable<T>) {}

  transform(valor: unknown): T {
    const r = this.esquema.safeParse(valor);
    if (!r.success) {
      throw new ErrorValidacion(r.error.issues[0]?.message ?? 'Datos inválidos');
    }
    return r.data;
  }
}

import { Injectable } from '@nestjs/common';

/** Fuente de la hora actual. Se reemplaza en las pruebas para simular el paso del tiempo. */
@Injectable()
export class Reloj {
  ahora(): Date {
    return new Date();
  }
}

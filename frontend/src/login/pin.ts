export const PIN_MINIMO = 4;
export const PIN_MAXIMO = 6;

/** Agrega un dígito (0–9) sin pasar de 6. */
export function agregarDigito(pin: string, digito: string): string {
  if (!/^\d$/.test(digito) || pin.length >= PIN_MAXIMO) return pin;
  return pin + digito;
}

export function borrarDigito(pin: string): string {
  return pin.slice(0, -1);
}

/** "Entrar" se activa con 4 a 6 dígitos (el PIN no tiene largo fijo). */
export function pinListo(pin: string): boolean {
  return pin.length >= PIN_MINIMO && pin.length <= PIN_MAXIMO;
}

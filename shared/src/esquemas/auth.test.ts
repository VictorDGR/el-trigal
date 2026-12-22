import { describe, expect, it } from 'vitest';
import { CambioPasswordAdminSchema, LoginAdminSchema, LoginPinSchema } from './auth';
import { CrearCajeroSchema, EditarCajeroSchema } from './cajeros';

const primerMensaje = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.error?.issues[0]?.message;

describe('LoginPinSchema', () => {
  it.each(['1234', '12345', '123456'])('acepta PIN %s', (pin) => {
    expect(LoginPinSchema.safeParse({ cajeroId: 1, pin }).success).toBe(true);
  });
  it.each(['123', '1234567', '12a4', '', ' 1234'])('rechaza PIN "%s"', (pin) => {
    const r = LoginPinSchema.safeParse({ cajeroId: 1, pin });
    expect(r.success).toBe(false);
    expect(primerMensaje(r)).toBe('El PIN debe tener de 4 a 6 dígitos');
  });
  it('rechaza PIN numérico (debe ser texto: conserva ceros a la izquierda)', () => {
    expect(LoginPinSchema.safeParse({ cajeroId: 1, pin: 1234 }).success).toBe(false);
  });
  it('rechaza cajeroId inválido', () => {
    expect(LoginPinSchema.safeParse({ cajeroId: 0, pin: '1234' }).success).toBe(false);
  });
});

describe('LoginAdminSchema', () => {
  it('acepta usuario y contraseña', () => {
    expect(LoginAdminSchema.safeParse({ usuario: 'admin', password: 'x' }).success).toBe(true);
  });
  it('rechaza usuario vacío', () => {
    expect(primerMensaje(LoginAdminSchema.safeParse({ usuario: ' ', password: 'x' }))).toBe('Escribe tu usuario');
  });
});

describe('CambioPasswordAdminSchema', () => {
  it('acepta un cambio válido', () => {
    expect(CambioPasswordAdminSchema.safeParse({ passwordActual: 'vieja-123', passwordNueva: 'nueva-1234' }).success).toBe(true);
  });
  it('rechaza nueva con menos de 8 caracteres', () => {
    const r = CambioPasswordAdminSchema.safeParse({ passwordActual: 'vieja-123', passwordNueva: '1234567' });
    expect(primerMensaje(r)).toBe('La contraseña nueva debe tener al menos 8 caracteres');
  });
  it('rechaza nueva igual a la actual', () => {
    const r = CambioPasswordAdminSchema.safeParse({ passwordActual: 'misma-clave', passwordNueva: 'misma-clave' });
    expect(primerMensaje(r)).toBe('La contraseña nueva debe ser distinta de la actual');
  });
});

describe('Esquemas de cajeros', () => {
  it('crear: acepta nombre y PIN', () => {
    expect(CrearCajeroSchema.safeParse({ nombre: 'Ana', pin: '0042' }).success).toBe(true);
  });
  it('crear: rechaza nombre vacío', () => {
    expect(CrearCajeroSchema.safeParse({ nombre: '  ', pin: '1234' }).success).toBe(false);
  });
  it('editar: acepta solo activo', () => {
    expect(EditarCajeroSchema.safeParse({ activo: false }).success).toBe(true);
  });
  it('editar: rechaza objeto vacío', () => {
    expect(primerMensaje(EditarCajeroSchema.safeParse({}))).toBe('No hay cambios para guardar');
  });
});

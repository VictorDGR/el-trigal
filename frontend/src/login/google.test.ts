import { describe, expect, it } from 'vitest';
import { destinoTrasGoogle, googleSoloDesdePc, leerFragmento, mensajeErrorGoogle, urlIngresoGoogle } from './google';

describe('ingreso con Google (SPEC-009)', () => {
  it('lee el token del fragmento', () => {
    expect(leerFragmento('#token=abc.def.ghi')).toEqual({ token: 'abc.def.ghi', error: undefined, volver: 'portal' });
  });

  it('lee el error y el destino de retorno', () => {
    expect(leerFragmento('#error=cancelado&volver=admin')).toEqual({ token: undefined, error: 'cancelado', volver: 'admin' });
    expect(leerFragmento('')).toEqual({ token: undefined, error: undefined, volver: 'portal' });
  });

  it('mensajes en español; código desconocido → mensaje genérico', () => {
    expect(mensajeErrorGoogle('cancelado')).toBe('Cancelaste el ingreso con Google.');
    expect(mensajeErrorGoogle('admin_sin_vincular')).toContain('Entra con tu contraseña');
    expect(mensajeErrorGoogle('otro')).toBe('No se pudo entrar con Google. Inténtalo de nuevo.');
  });

  it('redirige según el rol y el perfil', () => {
    expect(destinoTrasGoogle({ rol: 'ADMIN' })).toBe('/admin');
    expect(destinoTrasGoogle({ rol: 'CLIENTE', perfilCompleto: false })).toBe('/portal/bienvenida');
    expect(destinoTrasGoogle({ rol: 'CLIENTE', perfilCompleto: true })).toBe('/portal');
  });

  it('solo desde la PC mientras el sistema está en la red local por http', () => {
    expect(googleSoloDesdePc({ protocol: 'http:', hostname: 'localhost' })).toBe(false);
    expect(googleSoloDesdePc({ protocol: 'http:', hostname: '127.0.0.1' })).toBe(false);
    expect(googleSoloDesdePc({ protocol: 'http:', hostname: '192.168.1.18' })).toBe(true);
    expect(googleSoloDesdePc({ protocol: 'https:', hostname: 'eltrigal.example' })).toBe(false);
  });

  it('la dirección de inicio lleva el destino', () => {
    expect(urlIngresoGoogle('admin')).toBe('/api/auth/google?volver=admin');
  });
});

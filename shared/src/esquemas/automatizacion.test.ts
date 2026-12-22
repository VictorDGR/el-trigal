import { describe, expect, it } from 'vitest';
import { CONFIG_AUTOMATIZACION_POR_DEFECTO, ConfiguracionAutomatizacionSchema, creditosEstimados, esperaTrasFallo } from './automatizacion';

describe('reintentos (SPEC-013 M3)', () => {
  it('1 inicial + 6 reintentos: 1, 5, 15, 60, 180, 360 min; después FALLIDO', () => {
    expect([1, 2, 3, 4, 5, 6].map(esperaTrasFallo)).toEqual([1, 5, 15, 60, 180, 360]);
    expect(esperaTrasFallo(7)).toBeNull();
  });
});

describe('configuración', () => {
  it('valores por defecto válidos; errores en español', () => {
    expect(ConfiguracionAutomatizacionSchema.safeParse(CONFIG_AUTOMATIZACION_POR_DEFECTO).success).toBe(true);
    expect(ConfiguracionAutomatizacionSchema.safeParse({ ...CONFIG_AUTOMATIZACION_POR_DEFECTO, umbralDescuadreCentavos: 0 }).error?.issues[0]?.message).toBe('El umbral debe ser mayor a 0');
    expect(ConfiguracionAutomatizacionSchema.safeParse({ ...CONFIG_AUTOMATIZACION_POR_DEFECTO, horaCierre: '8pm' }).error?.issues[0]?.message).toBe('Hora inválida (usa HH:MM)');
    expect(ConfiguracionAutomatizacionSchema.safeParse({ ...CONFIG_AUTOMATIZACION_POR_DEFECTO, horaCierreForzado: '19:00' }).error?.issues[0]?.message).toBe('El cierre forzado debe ser después de la hora de cierre');
  });
});

describe('créditos estimados (SPEC-014 C9)', () => {
  it('por tipo y subtipo', () => {
    expect(creditosEstimados('TURNO_CERRADO', null)).toBe(5);
    expect(creditosEstimados('AUDITORIA', 'CAJERO_CREADO')).toBe(5);
    expect(creditosEstimados('AUDITORIA', 'PRECIO_CAMBIADO')).toBe(6);
    expect(creditosEstimados('CIERRE_DIA', null)).toBe(12);
    expect(creditosEstimados('RESUMEN_PARCIAL', null)).toBe(11);
  });
});

import { describe, expect, it } from 'vitest';
import {
  ConfiguracionNegocioSchema,
  diaSemanaNegocio,
  etiquetaVendaje,
  NEGOCIO_POR_DEFECTO,
  redondearDisponible,
  textoDisponible,
  textoHorarioHoy,
} from './negocio';

describe('disponible aproximado (SPEC-010 §4)', () => {
  it.each([
    [0, null],
    [9, null],
    [10, 10],
    [127, 120],
    [-30, null],
  ])('%i → %s', (queda, esperado) => expect(redondearDisponible(queda)).toBe(esperado));

  it('texto', () => {
    expect(textoDisponible(120)).toBe('~120 u.');
    expect(textoDisponible(null)).toBe('Consultar en mostrador');
  });
});

describe('etiqueta de vendaje', () => {
  it('lee porcentaje y umbral', () => {
    expect(etiquetaVendaje(15, 1000)).toBe('+15 % de yapa desde Bs 10');
    expect(etiquetaVendaje(15, 1050)).toBe('+15 % de yapa desde Bs 10,50');
    expect(etiquetaVendaje(10, 0)).toBe('+10 % de yapa');
    expect(etiquetaVendaje(0, 0)).toBe('Sin vendaje');
  });
});

describe('horario de hoy en La Paz', () => {
  it('día de la semana con la hora de La Paz (UTC−4)', () => {
    // Martes 22/12/2026 02:00 UTC = lunes 21/12 22:00 en La Paz
    expect(diaSemanaNegocio(new Date('2026-12-22T02:00:00Z'))).toBe(1);
    expect(diaSemanaNegocio(new Date('2026-12-27T15:00:00Z'))).toBe(7);
  });

  it('texto del horario', () => {
    const h = NEGOCIO_POR_DEFECTO.horario;
    expect(textoHorarioHoy(h, new Date('2026-12-22T15:00:00Z'))).toBe('Hoy: 06:00–20:00');
    expect(textoHorarioHoy(h, new Date('2026-12-27T15:00:00Z'))).toBe('Hoy: 06:00–12:00');
    const cerrado = h.map((d) => (d.dia === 7 ? { ...d, abierto: false } : d));
    expect(textoHorarioHoy(cerrado, new Date('2026-12-27T15:00:00Z'))).toBe('Hoy cerrado');
  });
});

describe('ConfiguracionNegocioSchema', () => {
  const valida = { ...NEGOCIO_POR_DEFECTO };

  it('acepta los valores por defecto y normaliza WhatsApp', () => {
    const r = ConfiguracionNegocioSchema.parse({ ...valida, whatsapp: '+591 7123 4567' });
    expect(r.whatsapp).toBe('59171234567');
  });

  it.each([
    [{ heroTitulo: 'Corto' }, 'El título debe tener entre 10 y 80 caracteres'],
    [{ heroDestacado: 'baguette' }, 'La palabra destacada debe estar dentro del título'],
    [{ enlaceMaps: 'https://ejemplo.com/mapa' }, 'El enlace de Maps debe ser de Google Maps'],
    [{ whatsapp: '2123 4567' }, 'El WhatsApp debe ser un celular de Bolivia (8 dígitos, empieza con 6 o 7)'],
    [{ franja: ['No', 'Recién horneado'] }, 'Cada frase de la franja debe tener entre 3 y 40 caracteres'],
    [{ franja: ['Recién'] }, 'La franja debe tener entre 2 y 8 frases'],
    [{ horario: NEGOCIO_POR_DEFECTO.horario.map((d) => (d.dia === 1 ? { ...d, abre: '21:00' } : d)) }, 'El horario del lunes: la hora de apertura debe ser antes del cierre'],
  ])('rechaza %o', (cambio, mensaje) => {
    const r = ConfiguracionNegocioSchema.safeParse({ ...valida, ...cambio });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(mensaje);
  });

  it('acepta enlaces de Google Maps', () => {
    expect(ConfiguracionNegocioSchema.safeParse({ ...valida, enlaceMaps: 'https://maps.app.goo.gl/abc123' }).success).toBe(true);
  });
});

import { formatearHora, formatearWhatsApp, resumirHorario } from './negocio';

describe('pie de la portada', () => {
  it('resume el horario agrupando días seguidos', () => {
    expect(resumirHorario(NEGOCIO_POR_DEFECTO.horario)).toEqual(['Lun–Sáb 06:00–20:00', 'Dom 06:00–12:00']);
    const conCierre = NEGOCIO_POR_DEFECTO.horario.map((d) => (d.dia === 3 ? { ...d, abierto: false } : d));
    expect(resumirHorario(conCierre)).toEqual(['Lun–Mar 06:00–20:00', 'Mié cerrado', 'Jue–Sáb 06:00–20:00', 'Dom 06:00–12:00']);
  });

  it('formatea WhatsApp y la hora de La Paz', () => {
    expect(formatearWhatsApp('59173891331')).toBe('+591 7389 1331');
    expect(formatearHora('2026-12-22T14:42:00.000Z')).toBe('10:42');
  });
});

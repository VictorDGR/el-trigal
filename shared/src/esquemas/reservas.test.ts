import { describe, expect, it } from 'vitest';
import { NEGOCIO_POR_DEFECTO } from './negocio';
import {
  ConfiguracionReservasSchema,
  CrearReservaSchema,
  cupoPorDefecto,
  diasReservables,
  estadoVisible,
  estimarReserva,
  instanteLaPaz,
  RESERVAS_POR_DEFECTO,
  validarRetiro,
} from './reservas';

const horario = NEGOCIO_POR_DEFECTO.horario; // lun–sáb 06–20, dom 06–12
// Martes 22/12/2026 08:10 en La Paz = 12:10 UTC
const AHORA = new Date('2026-12-22T12:10:00Z');

describe('fechas y horas en La Paz', () => {
  it('instante de una hora local', () => {
    expect(instanteLaPaz('2026-12-22', '07:30').toISOString()).toBe('2026-12-22T11:30:00.000Z');
  });

  it('días reservables: hoy desde la hora mínima (30 min) y mañana completo', () => {
    const [hoy, manana] = diasReservables(AHORA, horario, 1, 30);
    expect(hoy).toMatchObject({ fecha: '2026-12-22', etiqueta: 'Hoy', abierto: true });
    expect(hoy!.horas[0]).toBe('09:00'); // 08:10 + 30 = 08:40 → primera media hora válida 09:00
    expect(hoy!.horas.at(-1)).toBe('19:30');
    expect(manana).toMatchObject({ fecha: '2026-12-23', etiqueta: 'Mañana' });
    expect(manana!.horas[0]).toBe('06:00');
  });

  it('domingo cierra a las 12; día cerrado sin horas', () => {
    const sab = new Date('2026-12-26T12:00:00Z'); // sábado
    const dom = diasReservables(sab, horario, 1, 30)[1]!;
    expect(dom.horas.at(-1)).toBe('11:30');
    const cerrado = horario.map((d) => (d.dia === 3 ? { ...d, abierto: false } : d));
    expect(diasReservables(AHORA, cerrado, 1, 30)[1]).toMatchObject({ abierto: false, horas: [] });
  });

  it('validar retiro', () => {
    expect(validarRetiro(AHORA, '2026-12-22', '09:00', horario, 1, 30)).toBeNull();
    expect(validarRetiro(AHORA, '2026-12-22', '08:20', horario, 1, 30)?.mensaje).toBe('Reserva con al menos 30 minutos de anticipación');
    expect(validarRetiro(AHORA, '2026-12-22', '20:00', horario, 1, 30)?.mensaje).toBe('Elige una hora dentro del horario de atención (06:00–20:00)');
    expect(validarRetiro(AHORA, '2026-12-24', '09:00', horario, 1, 30)?.mensaje).toBe('Solo puedes reservar para hoy o mañana');
    expect(validarRetiro(AHORA, '2026-12-21', '09:00', horario, 1, 30)?.mensaje).toBe('Solo puedes reservar para hoy o mañana');
    const cerrado = horario.map((d) => (d.dia === 3 ? { ...d, abierto: false } : d));
    expect(validarRetiro(AHORA, '2026-12-23', '09:00', cerrado, 1, 30)).toEqual({ status: 409, mensaje: 'Ese día estamos cerrados' });
  });
});

describe('estimado con el cálculo de venta (P3)', () => {
  const tipos = new Map([
    [1, { precioCentavos: 80, vendajePorcentaje: 15, umbralVendajeCentavos: 1000 }],
    [2, { precioCentavos: 90, vendajePorcentaje: 0, umbralVendajeCentavos: 0 }],
  ]);
  it('100 normales → 115 con yapa; 50 hamburguesa sin yapa', () => {
    const r = estimarReserva([{ tipoPanId: 1, cantidad: 100 }, { tipoPanId: 2, cantidad: 50 }], tipos);
    expect(r.lineas.map((l) => l.panesEntregados)).toEqual([115, 50]);
    expect(r.totalEstimadoCentavos).toBe(8000 + 4500);
    expect(r.totalPanesEntregados).toBe(165);
  });
  it('bajo el umbral no hay yapa', () => {
    expect(estimarReserva([{ tipoPanId: 1, cantidad: 10 }], tipos).lineas[0]!.panesEntregados).toBe(10);
  });
});

describe('estado visible', () => {
  it('una activa con el límite pasado se ve vencida', () => {
    expect(estadoVisible('CONFIRMADA', '2026-12-22T12:00:00Z', AHORA)).toBe('VENCIDA');
    expect(estadoVisible('CONFIRMADA', '2026-12-22T13:00:00Z', AHORA)).toBe('CONFIRMADA');
    expect(estadoVisible('ENTREGADA', '2026-12-22T12:00:00Z', AHORA)).toBe('ENTREGADA');
  });
});

describe('esquemas', () => {
  it('pedido válido e inválidos', () => {
    expect(CrearReservaSchema.safeParse({ fecha: '2026-12-22', hora: '09:00', lineas: [{ tipoPanId: 1, cantidad: 100 }] }).success).toBe(true);
    expect(CrearReservaSchema.safeParse({ fecha: '2026-12-22', hora: '09:00', lineas: [] }).error?.issues[0]?.message).toBe('Elige al menos un tipo de pan');
    expect(CrearReservaSchema.safeParse({ fecha: '2026-12-22', hora: '09:00', lineas: [{ tipoPanId: 1, cantidad: 0 }] }).error?.issues[0]?.message).toBe('La cantidad debe ser un número entero mayor que cero');
    expect(CrearReservaSchema.safeParse({ fecha: '2026-12-22', hora: '9', lineas: [{ tipoPanId: 1, cantidad: 1 }] }).error?.issues[0]?.message).toBe('Elige la hora de retiro');
  });

  it('configuración y cupo por defecto', () => {
    expect(cupoPorDefecto([{ id: 1, nombre: 'Pan normal' }, { id: 2, nombre: 'Pan hamburguesa' }])).toEqual({ '1': 300, '2': 150 });
    const ok = { ...RESERVAS_POR_DEFECTO, reservaCupoFuturo: { '1': 300 } };
    expect(ConfiguracionReservasSchema.safeParse(ok).success).toBe(true);
    expect(ConfiguracionReservasSchema.safeParse({ ...ok, reservaDiasMaximos: 5 }).error?.issues[0]?.message).toBe('Los días máximos deben estar entre 0 y 3');
  });
});

import { ConfirmarReservaSchema, RechazarReservaSchema, textoFaltante } from './reservas';

describe('mostrador (SPEC-012)', () => {
  it('texto del aviso de E9', () => {
    expect(textoFaltante({ tipoPanId: 1, nombre: 'Pan normal', faltan: 22 })).toBe('Faltan 22 panes normal para cubrir las reservas confirmadas de hoy');
    expect(textoFaltante({ tipoPanId: 2, nombre: 'Pan hamburguesa', faltan: 1 })).toBe('Faltan 1 pan hamburguesa para cubrir las reservas confirmadas de hoy');
  });

  it('confirmar: hora HH:MM, cantidades positivas; rechazar exige motivo', () => {
    expect(ConfirmarReservaSchema.safeParse({}).success).toBe(true);
    expect(ConfirmarReservaSchema.safeParse({ listoA: '8:30' }).error?.issues[0]?.message).toBe('Escribe la hora como HH:MM');
    expect(ConfirmarReservaSchema.safeParse({ lineas: [{ tipoPanId: 1, cantidad: 0 }] }).error?.issues[0]?.message).toBe('La cantidad debe ser un número entero mayor que cero');
    expect(RechazarReservaSchema.safeParse({ motivo: ' ' }).error?.issues[0]?.message).toBe('Escribe el motivo del rechazo');
  });
});

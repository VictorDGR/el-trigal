import { describe, expect, it } from 'vitest';
import { BuscarClientesSchema, CrearClienteSchema, EditarClienteSchema } from './clientes';
import { FiltroAnulacionesSchema, ResolverSolicitudSchema, SolicitarAnulacionSchema } from './anulaciones';
import { detalleVenta } from './ventas';

describe('clientes', () => {
  it('crear: solo nombre obligatorio; vacíos → undefined; forzar por defecto false', () => {
    expect(CrearClienteSchema.parse({ nombre: ' Doña Rosa ', celular: '', ciNit: '  ' })).toEqual({ nombre: 'Doña Rosa', forzar: false });
  });
  it('crear: rechaza sin nombre', () => {
    expect(CrearClienteSchema.safeParse({ nombre: '  ' }).error?.issues[0]?.message).toBe('Escribe el nombre del cliente');
  });
  it('editar: vacío borra el dato (null); sin cambios → error', () => {
    expect(EditarClienteSchema.parse({ celular: '' })).toEqual({ celular: null });
    expect(EditarClienteSchema.safeParse({}).error?.issues[0]?.message).toBe('No hay cambios para guardar');
  });
  it('buscar: q opcional', () => {
    expect(BuscarClientesSchema.parse({ q: ' rosa ' })).toEqual({ q: 'rosa' });
  });
});

describe('anulaciones', () => {
  it('motivo obligatorio (mín. 3)', () => {
    expect(SolicitarAnulacionSchema.safeParse({ motivo: ' ' }).success).toBe(false);
    expect(SolicitarAnulacionSchema.parse({ motivo: ' Cobré de más ' })).toEqual({ motivo: 'Cobré de más' });
  });
  it('comentario opcional; estado válido', () => {
    expect(ResolverSolicitudSchema.parse({ comentario: '' })).toEqual({});
    expect(FiltroAnulacionesSchema.safeParse({ estado: 'OTRO' }).success).toBe(false);
  });
});

describe('detalleVenta', () => {
  it('"Normal 100+15 · Hamburguesa 50"', () => {
    expect(
      detalleVenta([
        { tipoPanNombre: 'Pan normal', panesPagados: 100, panesVendaje: 15 },
        { tipoPanNombre: 'Pan hamburguesa', panesPagados: 50, panesVendaje: 0 },
      ]),
    ).toBe('Normal 100+15 · Hamburguesa 50');
  });
});

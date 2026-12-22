import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { detalleVenta, FiltroVentasSchema, formatearBs, formatearFechaHora, totalizarVentas, type VentaApi } from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { aParametros, FiltrosVentas, filtroInicial } from '../componentes/FiltrosVentas';
import { EstadoVenta, TarjetaVenta } from '../componentes/TarjetaVenta';
import { Boton } from '../ui/Boton';
import { cx } from '../ui/cx';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoLista } from '../ui/iconos';
import { SkeletonTarjetas } from '../ui/Skeleton';
import { Tabla } from '../ui/Tabla';

/** Admin → Ventas (SPEC-007 §3): filtros combinables y pie con totales del filtro. */
export function PaginaVentasAdmin() {
  const [filtro, setFiltro] = useState(filtroInicial);
  const [verFiltros, setVerFiltros] = useState(false);
  const parametros = aParametros(filtro);
  const valido = FiltroVentasSchema.safeParse(Object.fromEntries(new URLSearchParams(parametros)));
  const ventas = useQuery({
    queryKey: ['ventas-admin', parametros],
    queryFn: () => pedir<VentaApi[]>(`/ventas?${parametros}`),
    enabled: valido.success,
  });
  // Los totales del pie no cuentan anuladas aunque se muestren (como en los reportes).
  const t = totalizarVentas((ventas.data ?? []).filter((v) => v.estado === 'VALIDA'));
  const anuladas = (ventas.data ?? []).filter((v) => v.estado === 'ANULADA').length;

  return (
    <section className="flex flex-col gap-4 pb-48 md:pb-0">
      <div className="flex items-center justify-between gap-3">
        <h1 className="animate-entrar text-3xl font-bold">Ventas</h1>
        {/* En celular los filtros se pliegan para no ocupar toda la pantalla */}
        <Boton variante="secundario" className="md:hidden" aria-expanded={verFiltros} onClick={() => setVerFiltros((v) => !v)}>
          {verFiltros ? 'Ocultar filtros' : 'Filtros'}
        </Boton>
      </div>
      <div className={cx(verFiltros ? 'animate-aparecer block' : 'hidden', 'md:block')}>
        <FiltrosVentas valores={filtro} onCambiar={setFiltro} />
      </div>
      {!valido.success && <Aviso tipo="error">{valido.error.issues[0]?.message}</Aviso>}
      {ventas.isError && <Aviso tipo="error">{mensajeDeError(ventas.error)}</Aviso>}
      {ventas.isPending && valido.success && <SkeletonTarjetas />}
      {ventas.data?.length === 0 && <EstadoVacio icono={<IconoLista />} titulo="No hay ventas con estos filtros" texto="Prueba con otras fechas o quita algún filtro." />}
      {/* PC: tabla; celular: tarjetas */}
      {ventas.data && ventas.data.length > 0 && (
        <div className="hidden md:block">
          <Tabla
            etiqueta="Ventas"
            filas={ventas.data}
            clave={(v) => v.id}
            columnas={[
              { clave: 'fecha', titulo: 'Fecha y hora', celda: (v) => formatearFechaHora(v.creadaEn) },
              { clave: 'cajero', titulo: 'Cajero', celda: (v) => v.cajeroNombre },
              { clave: 'cliente', titulo: 'Cliente', celda: (v) => v.clienteNombre ?? 'Sin cliente' },
              { clave: 'detalle', titulo: 'Detalle', celda: (v) => detalleVenta(v.lineas) },
              { clave: 'metodo', titulo: 'Método', celda: (v) => (v.metodoPago === 'EFECTIVO' ? 'Efectivo' : 'QR') },
              { clave: 'total', titulo: 'Total', numerica: true, celda: (v) => formatearBs(v.totalCentavos), claseCelda: (v) => (v.estado === 'ANULADA' ? 'text-texto-suave line-through' : 'font-semibold') },
              { clave: 'estado', titulo: 'Estado', celda: (v) => (v.estado === 'ANULADA' || v.anulacion?.estado === 'PENDIENTE' || v.anulacion?.estado === 'RECHAZADA' ? <EstadoVenta venta={v} /> : 'Válida') },
            ]}
          />
        </div>
      )}
      <ul className="grid grid-cols-1 gap-3 md:hidden">
        {ventas.data?.map((v) => (
          <TarjetaVenta key={v.id} venta={v} mostrarCajero>
            <span className="text-sm text-texto-suave">{v.fechaNegocio.split('-').reverse().join('/')}</span>
          </TarjetaVenta>
        ))}
      </ul>

      {ventas.data && ventas.data.length > 0 && (
        <footer className="fixed inset-x-0 bottom-0 z-10 border-t border-borde bg-superficie/95 p-3 backdrop-blur md:sticky md:rounded-ds-lg md:border" data-prueba="pie-totales">
          <div className="mx-auto grid max-w-5xl grid-cols-3 gap-2 text-center sm:grid-cols-6">
            {[
              ['Total', formatearBs(t.totalCentavos)],
              ['Efectivo', formatearBs(t.efectivoCentavos)],
              ['QR', formatearBs(t.qrCentavos)],
              ['Ventas', String(t.ventas)],
              ['Panes pagados', String(t.panesPagados)],
              ['Vendaje', String(t.panesVendaje)],
            ].map(([titulo, valor]) => (
              <div key={titulo}>
                <div className="text-xs text-texto-suave">{titulo}</div>
                <div className="text-base font-bold tabular-nums sm:text-lg">{valor}</div>
              </div>
            ))}
          </div>
          {anuladas > 0 && <p className="mt-1 text-center text-xs text-texto-suave">{anuladas} anulada(s) visibles, no suman en los totales.</p>}
        </footer>
      )}
    </section>
  );
}

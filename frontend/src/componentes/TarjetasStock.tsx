import { useQuery } from '@tanstack/react-query';
import { calcularStock, calcularTotalCarro, type StockApi } from '@el-trigal/shared';
import { conRespaldo, useCajaLocal } from '../caja/local/CajaLocal';
import { mensajeDeError, pedir } from '../api/cliente';
import { nombreCorto } from '../caja/venta';
import { Skeleton } from '../ui/Skeleton';
import { Aviso } from './Aviso';

/** Stock del día por tipo: Producido · Entregado · Queda (rojo con "Revisar" si es negativo). */
export function TarjetasStock({ fecha, compacto = false }: { fecha?: string; compacto?: boolean }) {
  const stock = useQuery({
    queryKey: ['stock', fecha ?? 'hoy'],
    queryFn: () => conRespaldo(`stock:${fecha ?? 'hoy'}`, () => pedir<StockApi>(`/stock${fecha ? `?fecha=${fecha}` : ''}`)),
  });
  // SPEC-015 §5: sin conexión el stock es aproximado: último dato del servidor + lo pendiente en este dispositivo.
  const caja = useCajaLocal();
  const pendientes = fecha ? [] : caja.elementos.filter((e) => e.estado === 'PENDIENTE');
  const aproximado = !caja.enLinea || pendientes.length > 0;
  if (stock.isPending) return <div className="grid grid-cols-2 gap-2"><Skeleton className="h-24 rounded-ds-lg" /><Skeleton className="h-24 rounded-ds-lg" /></div>;
  if (stock.isError) return <Aviso tipo="error">{mensajeDeError(stock.error)}</Aviso>;
  const tipos = stock.data.tipos.map((t) => {
    let producido = t.producido;
    let entregado = t.entregado;
    for (const e of pendientes) {
      if (e.tipo === 'CARRO' && e.datos.tipoPanId === t.tipoPanId) producido += calcularTotalCarro(e.datos);
      if (e.tipo === 'VENTA') for (const l of e.datos.lineas) if (l.tipoPanId === t.tipoPanId) entregado += l.panesEntregados;
    }
    return { ...t, ...calcularStock(producido, entregado) };
  });

  return (
    <div className="flex flex-col gap-2">
    {aproximado && <p className="text-sm font-semibold text-aviso">Stock aproximado: último dato del servidor + lo pendiente en este dispositivo</p>}
    <div className={`grid gap-2 ${tipos.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`} aria-label="Stock del día">
      {tipos.map((t) => {
        const negativo = t.queda < 0;
        return (
          <div
            key={t.tipoPanId}
            className={`animate-aparecer rounded-ds-lg border-2 bg-superficie shadow-ds-sm ${compacto ? 'px-3 py-2' : 'p-4'} ${negativo ? 'border-peligro/40' : 'border-borde'}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="min-w-0 font-semibold break-words">{nombreCorto(t.nombre)}</span>
              {negativo && <span className="rounded-full bg-peligro-suave px-2 py-0.5 text-sm font-bold text-peligro">Revisar</span>}
            </div>
            <div className={`font-bold tabular-nums ${compacto ? 'text-2xl' : 'text-2xl sm:text-3xl'} ${negativo ? 'text-peligro' : 'text-primario'}`}>
              Queda {t.queda}
            </div>
            <div className="text-sm text-texto-suave tabular-nums">
              Producido {t.producido} · Entregado {t.entregado}
            </div>
          </div>
        );
      })}
    </div>
    </div>
  );
}

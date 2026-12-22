import type { TipoPanApi } from '@el-trigal/shared';
import { esHamburguesa, nombreCorto } from '../caja/venta';
import { IconoHamburguesa, IconoPanNormal } from '../ui/iconos';
import { SelectorTarjetas } from '../ui/Selector';
import { Campo } from './Formulario';

export interface ValoresCarro {
  tipoPanId: number | null;
  panesPorLata: string;
  latasCompletas: string;
  panesUltimaLata: string;
}

const ENTRADA_NUM =
  'min-h-14 w-full rounded-ds-md border-2 border-borde-control bg-superficie px-4 text-right text-2xl font-bold tabular-nums outline-none transition-colors duration-150 focus:border-primario';
const soloDigitos = (v: string) => v.replace(/\D/g, '').slice(0, 4);

/** Campos de un carro: tipo, panes por lata (precargado del tipo, editable), latas y última lata. */
export function CamposCarro({
  tipos,
  valores,
  onCambiar,
}: {
  tipos: TipoPanApi[];
  valores: ValoresCarro;
  onCambiar: (v: ValoresCarro) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <SelectorTarjetas
        etiqueta="Tipo de pan"
        valor={valores.tipoPanId}
        onCambiar={(id) => {
          const t = tipos.find((x) => x.id === id);
          if (t) onCambiar({ ...valores, tipoPanId: t.id, panesPorLata: String(t.panesPorLata) });
        }}
        opciones={tipos.map((t) => ({ valor: t.id, titulo: nombreCorto(t.nombre), subtitulo: `${t.panesPorLata} por lata`, icono: esHamburguesa(t) ? <IconoHamburguesa /> : <IconoPanNormal /> }))}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
        <Campo etiqueta="Panes por lata">
          <input inputMode="numeric" value={valores.panesPorLata} onChange={(e) => onCambiar({ ...valores, panesPorLata: soloDigitos(e.target.value) })} className={ENTRADA_NUM} />
        </Campo>
        <Campo etiqueta="Latas completas">
          <input inputMode="numeric" value={valores.latasCompletas} onChange={(e) => onCambiar({ ...valores, latasCompletas: soloDigitos(e.target.value) })} className={ENTRADA_NUM} />
        </Campo>
        <Campo etiqueta="Última lata (opcional)">
          <input inputMode="numeric" value={valores.panesUltimaLata} placeholder="0" onChange={(e) => onCambiar({ ...valores, panesUltimaLata: soloDigitos(e.target.value) })} className={ENTRADA_NUM} />
        </Campo>
      </div>
    </div>
  );
}

/** Convierte los textos del formulario a números (vacío en "última lata" = 0). */
export function numerosCarro(v: ValoresCarro) {
  return {
    tipoPanId: v.tipoPanId ?? 0,
    panesPorLata: Number(v.panesPorLata || 'NaN'),
    latasCompletas: Number(v.latasCompletas || 'NaN'),
    panesUltimaLata: Number(v.panesUltimaLata || '0'),
  };
}

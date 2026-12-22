import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fechaNegocio, type CajeroAdmin, type ClienteApi, type TipoPanApi } from '@el-trigal/shared';
import { pedir } from '../api/cliente';
import { nombreCorto } from '../caja/venta';
import { Campo, ENTRADA } from './Formulario';
import { useBuscarClientes } from './useBuscarClientes';

export interface ValoresFiltro {
  desde: string;
  hasta: string;
  tipoPanId: string;
  metodoPago: string;
  clienteId: string;
  clienteNombre: string;
  cajeroId: string;
  estado: string;
}

export function filtroInicial(): ValoresFiltro {
  const hoy = fechaNegocio();
  return { desde: hoy, hasta: hoy, tipoPanId: '', metodoPago: '', clienteId: '', clienteNombre: '', cajeroId: '', estado: '' };
}

/** "desde=…&hasta=…&tipoPanId=…" (solo los filtros con valor). */
export function aParametros(f: ValoresFiltro, incluirEstado = true): string {
  const { clienteNombre: _n, estado, ...resto } = f;
  const pares = Object.entries({ ...resto, ...(incluirEstado ? { estado } : {}) }).filter(([, v]) => v !== '');
  return new URLSearchParams(pares).toString();
}

/** Filtros combinables de SPEC-007 §3: rango, tipo de pan, método, cliente, cajero y estado. */
export function FiltrosVentas({ valores, onCambiar, conEstado = true }: { valores: ValoresFiltro; onCambiar: (v: ValoresFiltro) => void; conEstado?: boolean }) {
  const hoy = fechaNegocio();
  const tipos = useQuery({ queryKey: ['tipos-pan'], queryFn: () => pedir<TipoPanApi[]>('/tipos-pan') });
  const cajeros = useQuery({ queryKey: ['cajeros-admin'], queryFn: () => pedir<CajeroAdmin[]>('/usuarios/cajeros') });
  const cambiar = (p: Partial<ValoresFiltro>) => onCambiar({ ...valores, ...p });

  return (
    <div className="grid grid-cols-2 gap-3 rounded-ds-xl border border-borde bg-superficie p-4 shadow-ds-sm md:grid-cols-4">
      <Campo etiqueta="Desde">
        <input type="date" value={valores.desde} max={hoy} onChange={(e) => cambiar({ desde: e.target.value })} className={ENTRADA} />
      </Campo>
      <Campo etiqueta="Hasta">
        <input type="date" value={valores.hasta} max={hoy} onChange={(e) => cambiar({ hasta: e.target.value })} className={ENTRADA} />
      </Campo>
      <Campo etiqueta="Tipo de pan">
        <select value={valores.tipoPanId} onChange={(e) => cambiar({ tipoPanId: e.target.value })} className={ENTRADA}>
          <option value="">Todos</option>
          {tipos.data?.map((t) => (
            <option key={t.id} value={t.id}>
              {nombreCorto(t.nombre)}
            </option>
          ))}
        </select>
      </Campo>
      <Campo etiqueta="Método de pago">
        <select value={valores.metodoPago} onChange={(e) => cambiar({ metodoPago: e.target.value })} className={ENTRADA}>
          <option value="">Todos</option>
          <option value="EFECTIVO">Efectivo</option>
          <option value="QR">QR</option>
        </select>
      </Campo>
      <Campo etiqueta="Cajero">
        <select value={valores.cajeroId} onChange={(e) => cambiar({ cajeroId: e.target.value })} className={ENTRADA}>
          <option value="">Todos</option>
          {cajeros.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </Campo>
      {conEstado && (
        <Campo etiqueta="Estado">
          <select value={valores.estado} onChange={(e) => cambiar({ estado: e.target.value })} className={ENTRADA}>
            <option value="">Todas</option>
            <option value="VALIDA">Válidas</option>
            <option value="ANULADA">Anuladas</option>
          </select>
        </Campo>
      )}
      <div className="col-span-2">
        <ElegirCliente
          clienteId={valores.clienteId}
          nombre={valores.clienteNombre}
          onElegir={(c) => cambiar({ clienteId: c ? String(c.id) : '', clienteNombre: c?.nombre ?? '' })}
        />
      </div>
    </div>
  );
}

function ElegirCliente({ clienteId, nombre, onElegir }: { clienteId: string; nombre: string; onElegir: (c: ClienteApi | null) => void }) {
  const [texto, setTexto] = useState('');
  const [abierto, setAbierto] = useState(false);
  const resultados = useBuscarClientes(texto, abierto);
  if (clienteId) {
    return (
      <Campo etiqueta="Cliente">
        <div className="flex min-h-12 items-center gap-2 rounded-ds-md border-2 border-primario bg-acento-suave px-3">
          <span className="min-w-0 flex-1 truncate text-lg font-semibold text-primario">{nombre}</span>
          <button type="button" onClick={() => onElegir(null)} className="min-h-10 rounded-lg px-2 font-semibold hover:bg-superficie" aria-label="Quitar cliente">
            ✕
          </button>
        </div>
      </Campo>
    );
  }
  return (
    <div className="relative">
      <Campo etiqueta="Cliente">
        <input
          value={texto}
          onFocus={() => setAbierto(true)}
          onChange={(e) => {
            setTexto(e.target.value);
            setAbierto(true);
          }}
          placeholder="Todos (escribe para buscar)"
          className={ENTRADA}
        />
      </Campo>
      {abierto && texto.trim() !== '' && (
        <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-ds-md border border-borde bg-superficie shadow-ds-lg">
          {resultados.data?.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  onElegir(c);
                  setTexto('');
                  setAbierto(false);
                }}
                className="min-h-12 w-full px-3 text-left hover:bg-superficie-hundida"
              >
                {c.nombre}
              </button>
            </li>
          ))}
          {resultados.data?.length === 0 && <li className="px-3 py-2 text-texto-suave">Sin resultados.</li>}
        </ul>
      )}
    </div>
  );
}

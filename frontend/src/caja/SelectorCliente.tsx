import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ClienteApi } from '@el-trigal/shared';
import { mensajeDeError } from '../api/cliente';
import { FormCliente } from '../componentes/FormCliente';
import { useBuscarClientes } from '../componentes/useBuscarClientes';
import { Boton } from '../ui/Boton';
import { cx } from '../ui/cx';
import { IconoUsuario } from '../ui/iconos';
import { Tarjeta } from '../ui/Tarjeta';
import { MENSAJES_SYNC } from '@el-trigal/shared';
import { useCajaLocal } from './local/CajaLocal';

/** Paso 5 de la venta: "Sin cliente" (por defecto), buscar o "+ Nuevo cliente" sin salir de la venta. */
export function SelectorCliente({ cliente, onCambiar }: { cliente: ClienteApi | null; onCambiar: (c: ClienteApi | null) => void }) {
  const qc = useQueryClient();
  const [modo, setModo] = useState<'cerrado' | 'buscar' | 'nuevo'>('cerrado');
  const [texto, setTexto] = useState('');
  // SPEC-015 §5: sin conexión se elige de los clientes guardados en el dispositivo; registrar uno nuevo necesita conexión.
  const caja = useCajaLocal();
  const resultados = useBuscarClientes(texto, modo === 'buscar' && caja.enLinea);
  const q = texto.trim().toLowerCase();
  const lista: ClienteApi[] | undefined = caja.enLinea
    ? resultados.data
    : (caja.catalogo?.clientes ?? [])
        .filter((c) => !q || c.nombre.toLowerCase().includes(q) || (c.celular ?? '').includes(q))
        .slice(0, 30)
        .map((c) => ({ ...c, ciNit: null, direccionTienda: null }));

  function elegir(c: ClienteApi | null) {
    onCambiar(c);
    setModo('cerrado');
    setTexto('');
  }

  return (
    <Tarjeta relleno="sm" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', cliente ? 'bg-acento-suave text-primario' : 'bg-superficie-hundida text-texto-suave')}>
          <IconoUsuario />
        </span>
        <div className="min-w-0 flex-1">
          <span className="block text-xs font-semibold tracking-wide text-texto-suave uppercase">Cliente</span>
          <span className="block truncate text-lg font-semibold" data-prueba="cliente-elegido">
            {cliente ? cliente.nombre : 'Sin cliente'}
          </span>
        </div>
        {cliente && (
          <Boton variante="fantasma" onClick={() => elegir(null)} aria-label="Quitar cliente (venta sin cliente)">
            Quitar
          </Boton>
        )}
        {modo === 'cerrado' && (
          <Boton variante="secundario" onClick={() => setModo('buscar')}>
            {cliente ? 'Cambiar' : 'Buscar'}
          </Boton>
        )}
      </div>

      {modo === 'buscar' && (
        <div className="flex flex-col gap-2">
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Nombre, celular o CI/NIT"
            autoFocus
            aria-label="Buscar cliente"
            className="min-h-12 w-full rounded-ds-md border-2 border-borde-control bg-superficie px-4 text-lg outline-none focus:border-primario"
          />
          {caja.enLinea && resultados.isError && <p className="text-sm font-medium text-peligro">{mensajeDeError(resultados.error)}</p>}
          <ul className="flex max-h-64 flex-col overflow-y-auto">
            {lista?.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => elegir(c)} className="flex min-h-12 w-full flex-col items-start rounded-ds-md px-3 py-2 text-left hover:bg-superficie-hundida">
                  <span className="text-lg font-semibold">{c.nombre}</span>
                  {(c.celular || c.ciNit) && <span className="text-sm text-texto-suave">{[c.celular, c.ciNit].filter(Boolean).join(' · ')}</span>}
                </button>
              </li>
            ))}
            {lista?.length === 0 && <li className="px-3 py-2 text-texto-suave">Sin resultados.</li>}
          </ul>
          <div className="grid grid-cols-2 gap-2">
            <Boton onClick={() => setModo('nuevo')} disabled={!caja.enLinea}>
              {caja.enLinea ? '+ Nuevo cliente' : MENSAJES_SYNC.necesitaConexion}
            </Boton>
            <Boton variante="secundario" onClick={() => setModo('cerrado')}>
              Cancelar
            </Boton>
          </div>
        </div>
      )}

      {modo === 'nuevo' && (
        <FormCliente
          nombreInicial={/\d/.test(texto) ? '' : texto}
          onCancelar={() => setModo('buscar')}
          onListo={(c) => {
            void qc.invalidateQueries({ queryKey: ['clientes'] });
            elegir(c);
          }}
        />
      )}
    </Tarjeta>
  );
}

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { MENSAJES_SYNC, type ClienteApi } from '@el-trigal/shared';
import { useCajaLocal } from './local/CajaLocal';
import { mensajeDeError } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { FormCliente } from '../componentes/FormCliente';
import { ENTRADA } from '../componentes/Formulario';
import { useBuscarClientes } from '../componentes/useBuscarClientes';
import { Boton } from '../ui/Boton';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoPersonas } from '../ui/iconos';
import { Modal } from '../ui/Modal';
import { SkeletonTarjetas } from '../ui/Skeleton';

/** /caja/clientes: buscar y registrar clientes. */
export function PaginaClientesCaja() {
  const qc = useQueryClient();
  const [texto, setTexto] = useState('');
  const [creando, setCreando] = useState(false);
  const [creado, setCreado] = useState<ClienteApi | null>(null);
  const clientes = useBuscarClientes(texto);
  const { enLinea } = useCajaLocal(); // SPEC-015 §5: registrar un cliente nuevo necesita conexión

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="animate-entrar text-3xl font-bold">Clientes</h1>
        <Boton tamano="lg" disabled={!enLinea} onClick={() => { setCreando(true); setCreado(null); }}>
          {enLinea ? '+ Nuevo cliente' : `+ Nuevo cliente · ${MENSAJES_SYNC.necesitaConexion}`}
        </Boton>
      </div>
      <Modal abierto={creando} onCerrar={() => setCreando(false)} titulo="Nuevo cliente">
        <FormCliente
          enModal
          nombreInicial={/\d/.test(texto) ? '' : texto}
          onCancelar={() => setCreando(false)}
          onListo={(c) => {
            setCreando(false);
            setCreado(c);
            void qc.invalidateQueries({ queryKey: ['clientes'] });
          }}
        />
      </Modal>
      {creado && <Aviso tipo="exito">Cliente listo: {creado.nombre}</Aviso>}
      <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre, celular o CI/NIT" className={ENTRADA} aria-label="Buscar cliente" />
      {clientes.isError && <Aviso tipo="error">{mensajeDeError(clientes.error)}</Aviso>}
      {clientes.isPending && <SkeletonTarjetas cantidad={4} alto="h-16" />}
      {clientes.data?.length === 0 && <EstadoVacio icono={<IconoPersonas />} titulo="No se encontraron clientes" texto="Prueba con otro nombre, celular o CI/NIT, o registra uno nuevo." />}
      <ul className="flex flex-col gap-2">
        {clientes.data?.map((c) => (
          <li key={c.id} className="animate-aparecer flex items-center gap-3 rounded-ds-lg border border-borde bg-superficie px-4 py-3 shadow-ds-sm">
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-acento-suave font-bold text-primario">{c.nombre.trim().charAt(0).toUpperCase()}</span>
            <div className="min-w-0">
            <div className="text-lg font-semibold">{c.nombre}</div>
            <div className="text-sm text-texto-suave">{[c.celular, c.ciNit, c.direccionTienda].filter(Boolean).join(' · ') || 'Sin datos de contacto'}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

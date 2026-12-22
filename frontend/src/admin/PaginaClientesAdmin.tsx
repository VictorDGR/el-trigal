import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  EditarClienteSchema,
  fechaNegocio,
  formatearBs,
  formatearFechaHora,
  type ClienteApi,
  type ClienteConEstadisticasApi,
  type HistorialClienteApi,
} from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { FormCliente } from '../componentes/FormCliente';
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO, Campo, ENTRADA } from '../componentes/Formulario';
import { TarjetaVenta } from '../componentes/TarjetaVenta';
import { Boton } from '../ui/Boton';
import { Modal } from '../ui/Modal';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoPersonas } from '../ui/iconos';
import { SelectorSegmentado } from '../ui/Selector';
import { CLAVE_VINCULOS_PENDIENTES, CuentasPortal, SolicitudesPortal } from './PortalAdmin';
import type { SolicitudVinculoApi } from '@el-trigal/shared';

type PestanaClientes = 'clientes' | 'solicitudes' | 'cuentas';

/** Admin → Clientes con pestañas: Clientes / Solicitudes del portal (N) / Cuentas del portal (SPEC-009 §5). */
export function PaginaClientesAdmin() {
  const [pestana, setPestana] = useState<PestanaClientes>('clientes');
  const pendientes = useQuery({ queryKey: CLAVE_VINCULOS_PENDIENTES, queryFn: () => pedir<SolicitudVinculoApi[]>('/vinculos?estado=PENDIENTE') });
  const cantidad = pendientes.data?.length ?? 0;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="animate-entrar text-3xl font-bold">Clientes</h1>
      <SelectorSegmentado
        etiqueta="Sección de clientes"
        valor={pestana}
        onCambiar={setPestana}
        opciones={[
          { valor: 'clientes', texto: 'Clientes' },
          { valor: 'solicitudes', texto: cantidad > 0 ? `Solicitudes (${cantidad})` : 'Solicitudes', etiquetaAccesible: `Solicitudes del portal, ${cantidad} pendientes` },
          { valor: 'cuentas', texto: 'Cuentas', etiquetaAccesible: 'Cuentas del portal' },
        ]}
      />
      <div key={pestana} className="animate-aparecer">
        {pestana === 'clientes' && <ListaClientes />}
        {pestana === 'solicitudes' && <SolicitudesPortal />}
        {pestana === 'cuentas' && <CuentasPortal />}
      </div>
    </section>
  );
}

/**
 * Admin → Clientes: compras, total y última visita en el rango elegido (SPEC-007 §4),
 * ordenados por total; buscar, editar y ver historial (SPEC-006).
 */
function ListaClientes() {
  const qc = useQueryClient();
  const hoy = fechaNegocio();
  const [texto, setTexto] = useState('');
  const [q, setQ] = useState('');
  const [desde, setDesde] = useState(`${hoy.slice(0, 8)}01`);
  const [hasta, setHasta] = useState(hoy);
  const [creando, setCreando] = useState(false);
  const [elegido, setElegido] = useState<number | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => setQ(texto.trim()), 250);
    return () => window.clearTimeout(id);
  }, [texto]);
  const rangoOk = desde !== '' && hasta !== '' && desde <= hasta;
  const parametros = new URLSearchParams({ desde, hasta, ...(q ? { q } : {}) }).toString();
  const clientes = useQuery({
    queryKey: ['clientes', 'admin', parametros],
    queryFn: () => pedir<ClienteConEstadisticasApi[]>(`/clientes?${parametros}`),
    enabled: rangoOk,
  });

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Boton tamano="lg" onClick={() => setCreando(true)}>
          + Nuevo cliente
        </Boton>
      </div>
      <Modal abierto={creando} onCerrar={() => setCreando(false)} titulo="Nuevo cliente">
        <FormCliente
          enModal
          onCancelar={() => setCreando(false)}
          onListo={(c) => {
            setCreando(false);
            setElegido(c.id);
            void qc.invalidateQueries({ queryKey: ['clientes'] });
          }}
        />
      </Modal>
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <Campo etiqueta="Desde">
          <input type="date" value={desde} max={hoy} onChange={(e) => setDesde(e.target.value)} className={ENTRADA} />
        </Campo>
        <Campo etiqueta="Hasta">
          <input type="date" value={hasta} max={hoy} onChange={(e) => setHasta(e.target.value)} className={ENTRADA} />
        </Campo>
      </div>
      {!rangoOk && <Aviso tipo="error">Revisa el rango de fechas.</Aviso>}
      <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre, celular o CI/NIT" className={ENTRADA} aria-label="Buscar cliente" />
      {clientes.isError && <Aviso tipo="error">{mensajeDeError(clientes.error)}</Aviso>}
      {clientes.data?.length === 0 && <Aviso tipo="info">No se encontraron clientes.</Aviso>}
      {/* PC: lista a la izquierda y detalle en panel lateral; celular: detalle debajo del cliente */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start">
      <ul className="flex flex-col gap-2">
        {clientes.data?.map((c) => (
          <li key={c.id} className="animate-aparecer rounded-ds-lg border border-borde bg-superficie shadow-ds-sm">
            <button type="button" onClick={() => setElegido(elegido === c.id ? null : c.id)} className="flex min-h-14 w-full flex-col items-start px-4 py-3 text-left">
              <span className="text-lg font-semibold">{c.nombre}</span>
              <span className="text-sm text-texto-suave">{[c.celular, c.ciNit, c.direccionTienda].filter(Boolean).join(' · ') || 'Sin datos de contacto'}</span>
              <span className="mt-1 text-base" data-prueba="estadisticas">
                <b>{c.compras ?? 0}</b> compras · <b>{formatearBs(c.totalCentavos ?? 0)}</b> · última visita{' '}
                {c.ultimaVisita ? formatearFechaHora(c.ultimaVisita) : '—'}
              </span>
            </button>
            {elegido === c.id && (
              <div className="lg:hidden">
                <DetalleCliente cliente={c} />
              </div>
            )}
          </li>
        ))}
      </ul>
      <aside className="sticky top-20 hidden lg:block">
        {(() => {
          const c = clientes.data?.find((x) => x.id === elegido);
          return c ? (
            <div key={c.id} className="animate-aparecer rounded-ds-lg border border-borde bg-superficie shadow-ds-sm">
              <p className="border-b border-borde px-4 py-3 text-xl font-bold">{c.nombre}</p>
              <DetalleCliente cliente={c} />
            </div>
          ) : (
            <EstadoVacio icono={<IconoPersonas />} titulo="Elige un cliente" texto="Toca un cliente de la lista para ver su historial y editar sus datos." />
          );
        })()}
      </aside>
      </div>
    </section>
  );
}

function DetalleCliente({ cliente }: { cliente: ClienteApi }) {
  const [editando, setEditando] = useState(false);
  const historial = useQuery({
    queryKey: ['cliente-historial', cliente.id],
    queryFn: () => pedir<HistorialClienteApi & { cliente: ClienteApi }>(`/clientes/${cliente.id}/historial`),
  });
  return (
    <div className="flex flex-col gap-3 border-t border-borde p-4">
      {editando ? (
        <EditarCliente cliente={cliente} onCerrar={() => setEditando(false)} />
      ) : (
        <button type="button" onClick={() => setEditando(true)} className={`${BOTON_SECUNDARIO} self-start`}>
          Editar datos
        </button>
      )}
      {historial.isError && <Aviso tipo="error">{mensajeDeError(historial.error)}</Aviso>}
      {historial.data && (
        <>
          <div className="grid grid-cols-3 gap-2 rounded-ds-md bg-superficie-hundida p-3 text-center">
            <div>
              <div className="text-2xl font-bold">{historial.data.ventasValidas}</div>
              <div className="text-sm text-texto-suave">ventas</div>
            </div>
            <div>
              <div className="text-2xl font-bold">{formatearBs(historial.data.totalCentavos)}</div>
              <div className="text-sm text-texto-suave">total</div>
            </div>
            <div>
              <div className="text-2xl font-bold">{historial.data.panesEntregados}</div>
              <div className="text-sm text-texto-suave">panes</div>
            </div>
          </div>
          {historial.data.ventas.length === 0 && <p className="text-texto-suave">Todavía no tiene ventas.</p>}
          <ul className="flex flex-col gap-2">
            {historial.data.ventas.map((v) => (
              <TarjetaVenta key={v.id} venta={v} mostrarCajero />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function EditarCliente({ cliente, onCerrar }: { cliente: ClienteApi; onCerrar: () => void }) {
  const qc = useQueryClient();
  const [nombre, setNombre] = useState(cliente.nombre);
  const [celular, setCelular] = useState(cliente.celular ?? '');
  const [ciNit, setCiNit] = useState(cliente.ciNit ?? '');
  const [direccionTienda, setDireccion] = useState(cliente.direccionTienda ?? '');
  const [error, setError] = useState<string | null>(null);
  const editar = useMutation({
    mutationFn: (cuerpo: object) => pedir<ClienteApi>(`/clientes/${cliente.id}`, { metodo: 'PATCH', cuerpo }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['clientes'] });
      onCerrar();
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  function guardar(e: FormEvent) {
    e.preventDefault();
    const d = EditarClienteSchema.safeParse({ nombre, celular, ciNit, direccionTienda });
    if (!d.success) {
      setError(d.error.issues[0]?.message ?? 'Datos inválidos');
      return;
    }
    editar.mutate(d.data);
  }

  return (
    <form onSubmit={guardar} noValidate className="flex flex-col gap-3">
      {error && <Aviso tipo="error">{error}</Aviso>}
      <Campo etiqueta="Nombre">
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} className={ENTRADA} />
      </Campo>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo etiqueta="Celular">
          <input value={celular} onChange={(e) => setCelular(e.target.value)} maxLength={20} inputMode="tel" className={ENTRADA} />
        </Campo>
        <Campo etiqueta="CI/NIT">
          <input value={ciNit} onChange={(e) => setCiNit(e.target.value)} maxLength={20} className={ENTRADA} />
        </Campo>
      </div>
      <Campo etiqueta="Dirección de la tienda">
        <input value={direccionTienda} onChange={(e) => setDireccion(e.target.value)} maxLength={150} className={ENTRADA} />
      </Campo>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={editar.isPending} className={`${BOTON_PRINCIPAL} sm:w-auto`}>
          Guardar
        </button>
        <button type="button" onClick={onCerrar} className={BOTON_SECUNDARIO}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

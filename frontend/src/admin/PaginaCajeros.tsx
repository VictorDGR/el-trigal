import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CrearCajeroSchema,
  EditarCajeroSchema,
  type CajeroAdmin,
  type EditarCajeroEntrada,
} from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { Badge } from '../ui/Badge';
import { Boton } from '../ui/Boton';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoCheck, IconoUsuario } from '../ui/iconos';
import { Modal, ModalConfirmar } from '../ui/Modal';
import { SkeletonTarjetas } from '../ui/Skeleton';
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO, Campo, ENTRADA } from '../componentes/Formulario';

const CLAVE = ['cajeros-admin'];

/** Gestión de cajeros: crear, editar nombre/PIN, activar/desactivar. Nunca muestra PINes. */
export function PaginaCajeros() {
  const [creando, setCreando] = useState(false);
  const cajeros = useQuery({ queryKey: CLAVE, queryFn: () => pedir<CajeroAdmin[]>('/usuarios/cajeros') });

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="animate-entrar text-3xl font-bold">Cajeros</h1>
        <Boton tamano="lg" onClick={() => setCreando(true)}>
          + Nuevo cajero
        </Boton>
      </div>

      <Modal abierto={creando} onCerrar={() => setCreando(false)} titulo="Nuevo cajero">
        {creando && <NuevoCajero alTerminar={() => setCreando(false)} />}
      </Modal>

      {cajeros.isPending && <SkeletonTarjetas cantidad={3} alto="h-16" />}
      {cajeros.isError && <Aviso tipo="error">{mensajeDeError(cajeros.error)}</Aviso>}
      {cajeros.data?.length === 0 && <EstadoVacio icono={<IconoUsuario className="h-7 w-7" />} titulo="Todavía no hay cajeros" texto="Crea el primero con su nombre y un PIN de 4 a 6 dígitos." />}
      <ul className="flex flex-col gap-3">
        {cajeros.data?.map((c) => <FilaCajero key={c.id} cajero={c} />)}
      </ul>
    </section>
  );
}

function useActualizarListas() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: CLAVE });
    void qc.invalidateQueries({ queryKey: ['cajeros-login'] });
  };
}

function NuevoCajero({ alTerminar }: { alTerminar: () => void }) {
  const actualizar = useActualizarListas();
  const [nombre, setNombre] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const crear = useMutation({
    mutationFn: (datos: { nombre: string; pin: string }) => pedir<CajeroAdmin>('/usuarios/cajeros', { metodo: 'POST', cuerpo: datos }),
    onSuccess: () => {
      actualizar();
      alTerminar();
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    const datos = CrearCajeroSchema.safeParse({ nombre, pin });
    if (!datos.success) {
      setError(datos.error.issues[0]?.message ?? 'Datos inválidos');
      return;
    }
    setError(null);
    crear.mutate(datos.data);
  }

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Campo etiqueta="Nombre">
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} className={ENTRADA} />
        </Campo>
        <Campo etiqueta="PIN (4 a 6 dígitos)">
          <EntradaPin valor={pin} onCambiar={setPin} />
        </Campo>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={crear.isPending} className={`${BOTON_PRINCIPAL} sm:w-auto`}>
          {crear.isPending ? 'Guardando…' : 'Crear cajero'}
        </button>
        <button type="button" onClick={alTerminar} className={BOTON_SECUNDARIO}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function FilaCajero({ cajero }: { cajero: CajeroAdmin }) {
  const actualizar = useActualizarListas();
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState(cajero.nombre);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmarDesactivar, setConfirmarDesactivar] = useState(false);

  const editar = useMutation({
    mutationFn: (datos: EditarCajeroEntrada) =>
      pedir<CajeroAdmin>(`/usuarios/cajeros/${cajero.id}`, { metodo: 'PATCH', cuerpo: datos }),
    onSuccess: () => {
      actualizar();
      setEditando(false);
      setConfirmarDesactivar(false);
      setPin('');
      setError(null);
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  function guardar(e: FormEvent) {
    e.preventDefault();
    const cambios = {
      ...(nombre.trim() !== cajero.nombre && { nombre }),
      ...(pin !== '' && { pin }),
    };
    const datos = EditarCajeroSchema.safeParse(cambios);
    if (!datos.success) {
      setError(datos.error.issues[0]?.message ?? 'Datos inválidos');
      return;
    }
    editar.mutate(datos.data);
  }

  function cambiarEstado() {
    if (cajero.activo) setConfirmarDesactivar(true); // se confirma en un Modal
    else editar.mutate({ activo: true });
  }

  return (
    <li className="animate-aparecer rounded-ds-lg border border-borde bg-superficie p-4 shadow-ds-sm">
      {(
        <div className="flex flex-wrap items-center gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-acento-suave font-bold text-primario">{cajero.nombre.trim().charAt(0).toUpperCase()}</span>
          <span className="min-w-0 flex-1 text-xl font-semibold break-words">{cajero.nombre}</span>
          <Badge tono={cajero.activo ? 'exito' : 'neutro'} icono={cajero.activo ? <IconoCheck className="h-4 w-4" /> : undefined}>
            {cajero.activo ? 'Activo' : 'Inactivo'}
          </Badge>
          <div className="flex w-full gap-2 sm:w-auto">
            <button type="button" onClick={() => setEditando(true)} className={`${BOTON_SECUNDARIO} flex-1 sm:flex-none`}>
              Editar
            </button>
            <button type="button" onClick={cambiarEstado} disabled={editar.isPending} className={`${BOTON_SECUNDARIO} flex-1 sm:flex-none`}>
              {cajero.activo ? 'Desactivar' : 'Activar'}
            </button>
          </div>
          {error && (
            <div className="w-full">
              <Aviso tipo="error">{error}</Aviso>
            </div>
          )}
        </div>
      )}
      <ModalConfirmar
        abierto={confirmarDesactivar}
        onCerrar={() => setConfirmarDesactivar(false)}
        onConfirmar={() => editar.mutate({ activo: false })}
        ocupado={editar.isPending}
        peligro
        titulo={`¿Desactivar a ${cajero.nombre}?`}
        mensaje="Ya no podrá entrar a la caja. Sus ventas no se borran y puedes volver a activarlo cuando quieras."
        textoConfirmar="Desactivar"
      />
      <Modal abierto={editando} onCerrar={() => { setEditando(false); setNombre(cajero.nombre); setPin(''); setError(null); }} titulo={`Editar a ${cajero.nombre}`}>
        <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
          {error && <Aviso tipo="error">{error}</Aviso>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Campo etiqueta="Nombre">
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} className={ENTRADA} />
            </Campo>
            <Campo etiqueta="PIN nuevo (déjalo vacío para no cambiarlo)">
              <EntradaPin valor={pin} onCambiar={setPin} />
            </Campo>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="submit" disabled={editar.isPending} className={`${BOTON_PRINCIPAL} sm:w-auto`}>
              {editar.isPending ? 'Guardando…' : 'Guardar'}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditando(false);
                setNombre(cajero.nombre);
                setPin('');
                setError(null);
              }}
              className={BOTON_SECUNDARIO}
            >
              Cancelar
            </button>
          </div>
        </form>
      </Modal>
    </li>
  );
}

function EntradaPin({ valor, onCambiar }: { valor: string; onCambiar: (v: string) => void }) {
  return (
    <input
      type="password"
      inputMode="numeric"
      autoComplete="new-password"
      maxLength={6}
      value={valor}
      onChange={(e) => onCambiar(e.target.value.replace(/\D/g, '').slice(0, 6))}
      className={ENTRADA}
    />
  );
}

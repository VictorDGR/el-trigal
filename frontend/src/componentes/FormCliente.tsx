import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CrearClienteSchema, type ClienteApi, type DuplicadoClienteApi } from '@el-trigal/shared';
import { ErrorApi, mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from './Aviso';
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO, Campo, ENTRADA } from './Formulario';

/**
 * Formulario "Nuevo cliente". Si ya existe uno con el mismo celular o CI/NIT
 * muestra el aviso con "Usar ese" o "Crear igual" (no bloquea).
 */
export function FormCliente({
  onListo,
  onCancelar,
  nombreInicial = '',
  enModal = false,
}: {
  onListo: (cliente: ClienteApi) => void;
  onCancelar: () => void;
  nombreInicial?: string;
  /** true: sin marco ni título (los pone el Modal). */
  enModal?: boolean;
}) {
  const [nombre, setNombre] = useState(nombreInicial);
  const [celular, setCelular] = useState('');
  const [ciNit, setCiNit] = useState('');
  const [direccionTienda, setDireccion] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [duplicado, setDuplicado] = useState<DuplicadoClienteApi | null>(null);

  const crear = useMutation({
    mutationFn: (cuerpo: object) => pedir<ClienteApi>('/clientes', { metodo: 'POST', cuerpo }),
    onSuccess: onListo,
    onError: (e) => {
      if (e instanceof ErrorApi && e.status === 409 && (e.datos as DuplicadoClienteApi | null)?.existente) {
        setDuplicado(e.datos as DuplicadoClienteApi);
        return;
      }
      setError(mensajeDeError(e));
    },
  });

  function enviar(forzar: boolean) {
    const datos = CrearClienteSchema.safeParse({ nombre, celular, ciNit, direccionTienda, forzar });
    if (!datos.success) {
      setError(datos.error.issues[0]?.message ?? 'Datos inválidos');
      return;
    }
    setError(null);
    setDuplicado(null);
    crear.mutate(datos.data);
  }

  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        enviar(false);
      }}
      noValidate
      className={enModal ? 'flex flex-col gap-3' : 'animate-aparecer flex flex-col gap-3 rounded-ds-lg border-2 border-acento bg-superficie p-4'}
    >
      {!enModal && <h3 className="text-xl font-semibold">Nuevo cliente</h3>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <Campo etiqueta="Nombre">
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} autoFocus className={ENTRADA} />
      </Campo>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo etiqueta="Celular (opcional)">
          <input value={celular} onChange={(e) => setCelular(e.target.value)} inputMode="tel" maxLength={20} className={ENTRADA} />
        </Campo>
        <Campo etiqueta="CI/NIT (opcional)">
          <input value={ciNit} onChange={(e) => setCiNit(e.target.value)} maxLength={20} className={ENTRADA} />
        </Campo>
      </div>
      <Campo etiqueta="Dirección de la tienda (opcional)">
        <input value={direccionTienda} onChange={(e) => setDireccion(e.target.value)} maxLength={150} className={ENTRADA} />
      </Campo>

      {duplicado ? (
        <div className="flex flex-col gap-2 rounded-ds-md border border-aviso/40 bg-acento-suave p-3" role="alert">
          <p className="text-lg font-semibold">{duplicado.message}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => onListo(duplicado.existente)} className={`${BOTON_PRINCIPAL} sm:w-auto`}>
              Usar ese
            </button>
            <button type="button" onClick={() => enviar(true)} className={BOTON_SECUNDARIO}>
              Crear igual
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="submit" disabled={crear.isPending} className={`${BOTON_PRINCIPAL} sm:w-auto`}>
            {crear.isPending ? 'Guardando…' : 'Guardar cliente'}
          </button>
          <button type="button" onClick={onCancelar} className={BOTON_SECUNDARIO}>
            Cancelar
          </button>
        </div>
      )}
    </form>
  );
}

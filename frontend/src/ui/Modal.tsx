import { useEffect, useRef, type ReactNode } from 'react';
import { Boton } from './Boton';
import { cx } from './cx';

/**
 * Modal accesible con <dialog> nativo (SPEC-008 §3): atrapa el foco, cierra con Esc y con el fondo,
 * y devuelve el foco al botón que lo abrió. Entra con fondo que aparece + panel scale(0.96)→1 (200 ms).
 */
export function Modal({
  abierto,
  onCerrar,
  titulo,
  children,
  acciones,
  ancho = 'md',
}: {
  abierto: boolean;
  onCerrar: () => void;
  titulo: string;
  children?: ReactNode;
  acciones?: ReactNode;
  ancho?: 'sm' | 'md' | 'lg';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);

  return (
    <dialog
      ref={ref}
      onClose={onCerrar}
      onCancel={(e) => {
        e.preventDefault();
        onCerrar();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onCerrar(); // clic en el fondo
      }}
      aria-labelledby="modal-titulo"
      className={cx(
        'ds-modal m-auto w-[calc(100%-2rem)] rounded-ds-xl bg-superficie p-0 text-texto shadow-ds-md backdrop:bg-texto/40',
        ancho === 'sm' ? 'max-w-sm' : ancho === 'lg' ? 'max-w-2xl' : 'max-w-md',
      )}
    >
      {abierto && (
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <h2 id="modal-titulo" className="text-xl font-bold">
            {titulo}
          </h2>
          {children}
          {acciones && <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{acciones}</div>}
        </div>
      )}
    </dialog>
  );
}

/** Confirmación (reemplaza window.confirm). */
export function ModalConfirmar({
  abierto,
  onCerrar,
  onConfirmar,
  titulo,
  mensaje,
  textoConfirmar,
  peligro = false,
  ocupado = false,
}: {
  abierto: boolean;
  onCerrar: () => void;
  onConfirmar: () => void;
  titulo: string;
  mensaje: ReactNode;
  textoConfirmar: string;
  peligro?: boolean;
  ocupado?: boolean;
}) {
  return (
    <Modal
      abierto={abierto}
      onCerrar={onCerrar}
      titulo={titulo}
      ancho="sm"
      acciones={
        <>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante={peligro ? 'peligro' : 'primario'} onClick={onConfirmar} disabled={ocupado} autoFocus>
            {ocupado ? 'Guardando…' : textoConfirmar}
          </Boton>
        </>
      }
    >
      <div className="text-base text-texto-suave">{mensaje}</div>
    </Modal>
  );
}

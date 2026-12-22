import { textoPendientesSalir } from '@el-trigal/shared';
import { useCajaLocal } from '../caja/local/CajaLocal';
import { useSesion } from '../sesion/SesionProvider';
import { clasesBoton } from '../ui/Boton';
import { Espiga } from './Espiga';

/** Barra superior con el logo, el usuario y el botón "Salir" (siempre visible). */
export function Encabezado() {
  const { usuario, salir } = useSesion();
  const caja = useCajaLocal();
  // SPEC-015 §6: avisar antes de cerrar sesión con ventas sin sincronizar (la cola no se borra, pero conviene esperar).
  const cerrarSesion = () => {
    if (caja.pendientes > 0 && !window.confirm(`${textoPendientesSalir(caja.pendientes)}. ¿Cerrar sesión igual?`)) return;
    salir();
  };
  return (
    <header className="sticky top-0 z-30 border-b border-borde bg-fondo/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
        <Espiga className="h-8 w-8 shrink-0" />
        <span className="text-xl font-bold tracking-tight">El Trigal</span>
        {usuario && (
          <span className="flex min-w-0 items-center gap-2 border-l border-borde pl-3">
            <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-acento-suave text-sm font-bold text-primario">
              {usuario.nombre.trim().charAt(0).toUpperCase()}
            </span>
            <span className="truncate text-base text-texto-suave">{usuario.nombre}</span>
          </span>
        )}
        <button type="button" onClick={cerrarSesion} className={`${clasesBoton({ variante: 'secundario', tamano: 'md' })} ml-auto shrink-0`}>
          Salir
        </button>
      </div>
    </header>
  );
}

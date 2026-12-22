import { Outlet } from 'react-router';
import { Encabezado } from '../componentes/Encabezado';

/** Marco del portal del cliente: encabezado con "Salir" y contenido centrado, celular primero. */
export function LayoutPortal() {
  return (
    <div className="min-h-dvh bg-[radial-gradient(ellipse_at_top,var(--color-acento-suave),transparent_45%)]">
      <Encabezado />
      <main className="mx-auto w-full max-w-2xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}

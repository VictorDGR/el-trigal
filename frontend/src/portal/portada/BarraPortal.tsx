import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Espiga } from '../../componentes/Espiga';
import { inicioDe, useSesion } from '../../sesion/SesionProvider';
import { clasesBoton } from '../../ui/Boton';
import { cx } from '../../ui/cx';
import { IconoMenu } from '../../ui/iconos';
import { Modal } from '../../ui/Modal';

const ENLACES = [
  { a: '#inicio', texto: 'Inicio' },
  { a: '#pan', texto: 'Nuestro pan' },
  { a: '#reservas', texto: 'Mis reservas' },
  { a: '#nosotros', texto: 'Nosotros' },
];

/** Barra superior de la portada (SPEC-010 §6.2, punto 1). Translúcida al bajar. */
export function BarraPortal() {
  const { usuario } = useSesion();
  const [conFondo, setConFondo] = useState(false);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const alBajar = () => setConFondo(window.scrollY > 8);
    alBajar();
    window.addEventListener('scroll', alBajar, { passive: true });
    return () => window.removeEventListener('scroll', alBajar);
  }, []);

  return (
    <header
      className={cx(
        'barra-portal fixed inset-x-0 top-0 z-40 border-b',
        conFondo ? 'border-borde bg-fondo/85 shadow-ds-sm backdrop-blur-md' : 'border-transparent bg-transparent',
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4">
        <a href="#inicio" className="flex min-h-12 items-center gap-2 rounded-ds-md pr-2">
          <Espiga className="h-8 w-8" />
          <span className="text-xl font-bold tracking-tight">El Trigal</span>
        </a>
        <nav aria-label="Secciones" className="ml-4 hidden items-center gap-1 md:flex">
          {ENLACES.map((e) => (
            <a key={e.a} href={e.a} className="flex min-h-12 items-center rounded-ds-md px-3 text-base font-semibold text-texto-suave transition-colors duration-150 hover:bg-superficie-hundida hover:text-texto">
              {e.texto}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Acceso />
          <button type="button" onClick={() => setMenu(true)} aria-label="Abrir menú" className={cx(clasesBoton({ variante: 'fantasma', tamano: 'md' }), 'w-12 px-0 md:hidden')}>
            <IconoMenu />
          </button>
        </div>
      </div>

      <Modal abierto={menu} onCerrar={() => setMenu(false)} titulo="Menú">
        <nav aria-label="Secciones" className="flex flex-col gap-1">
          {ENLACES.map((e) => (
            <a key={e.a} href={e.a} onClick={() => setMenu(false)} className="flex min-h-12 items-center rounded-ds-md px-3 text-lg font-semibold hover:bg-superficie-hundida">
              {e.texto}
            </a>
          ))}
          {usuario?.rol === 'CLIENTE' && (
            <Link to="/portal/cuenta" className="flex min-h-12 items-center rounded-ds-md px-3 text-lg font-semibold hover:bg-superficie-hundida">
              Mi cuenta
            </Link>
          )}
        </nav>
      </Modal>
    </header>
  );
}

/** "Entrar", avatar del cliente con menú, o "Ir a mi panel" para el personal (P2). */
function Acceso() {
  const { usuario, salir } = useSesion();
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => !caja.current?.contains(e.target as Node) && setAbierto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', esc);
    };
  }, [abierto]);

  if (!usuario) {
    return (
      <Link to="/portal/entrar" className={clasesBoton({ variante: 'secundario', tamano: 'md' })}>
        Entrar
      </Link>
    );
  }
  if (usuario.rol !== 'CLIENTE') {
    return (
      <Link to={inicioDe(usuario.rol)} className={clasesBoton({ variante: 'secundario', tamano: 'md' })}>
        Ir a mi panel
      </Link>
    );
  }
  return (
    <div ref={caja} className="relative">
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        aria-haspopup="menu"
        aria-label={`Cuenta de ${usuario.nombre}`}
        className="flex h-12 w-12 items-center justify-center rounded-full"
      >
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primario text-lg font-bold text-sobre-primario shadow-ds-sm">
          {usuario.nombre.trim().charAt(0).toUpperCase()}
        </span>
      </button>
      {abierto && (
        <div role="menu" className="animate-aparecer absolute right-0 mt-2 w-52 rounded-ds-lg border border-borde bg-superficie p-1.5 shadow-ds-md">
          <p className="truncate px-3 py-2 text-sm text-texto-suave">{usuario.nombre}</p>
          <Link role="menuitem" to="/portal/cuenta" className="flex min-h-12 items-center rounded-ds-md px-3 font-semibold hover:bg-superficie-hundida">
            Mi cuenta
          </Link>
          <button role="menuitem" type="button" onClick={() => salir()} className="flex min-h-12 w-full items-center rounded-ds-md px-3 text-left font-semibold hover:bg-superficie-hundida">
            Salir
          </button>
        </div>
      )}
    </div>
  );
}

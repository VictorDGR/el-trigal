import { useEffect } from 'react';
import { NEGOCIO_POR_DEFECTO } from '@el-trigal/shared';
import { BarraPortal } from './BarraPortal';
import { ComoFunciona } from './ComoFunciona';
import { Franja } from './Franja';
import { HayPan } from './HayPan';
import { Hero, usarNegocio } from './Hero';
import { MisReservas } from './MisReservas';
import { Nosotros } from './Nosotros';
import { Pie } from './Pie';
import './portada.css';

/** Portada pública (SPEC-010 §6.2): barra, hero, franja, pan, reservas, cómo funciona, nosotros y pie. */
export function PaginaPortada() {
  const negocio = usarNegocio().data ?? { ...NEGOCIO_POR_DEFECTO, fotos: [] };
  useEffect(() => {
    document.title = 'El Trigal · Panadería en Potosí';
  }, []);

  return (
    <div className="portada min-h-dvh">
      <a href="#contenido" className="sr-only z-50 rounded-ds-md bg-primario px-4 py-3 font-semibold text-sobre-primario focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Saltar al contenido
      </a>
      <BarraPortal />
      <main id="contenido">
        <Hero />
        <Franja frases={negocio.franja} />
        <HayPan negocio={negocio} />
        <MisReservas />
        <ComoFunciona />
        <Nosotros negocio={negocio} />
      </main>
      <Pie negocio={negocio} />
    </div>
  );
}

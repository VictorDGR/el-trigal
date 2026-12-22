import logo from '../assets/logo-trigal.png';

/**
 * Logo de El Trigal: espigas doradas (imagen elegida por el responsable, fondo transparente, 512 px).
 * Es decorativo: el nombre "El Trigal" siempre aparece en texto al lado.
 * `tono` se conserva por compatibilidad (el logo es dorado en ambos temas).
 */
export function Espiga({ className = 'h-8 w-8' }: { className?: string; tono?: 'cafe' | 'oro' }) {
  return <img src={logo} alt="" aria-hidden="true" draggable={false} className={`${className} object-contain select-none`} />;
}

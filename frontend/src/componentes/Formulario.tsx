/**
 * Puente de compatibilidad (Fase 1 → design system SPEC-008): las pantallas que importan
 * estas constantes usan ya los estilos del design system.
 */
import { clasesBoton } from '../ui/Boton';
export { Campo, clasesEntrada as ENTRADA } from '../ui/Campo';

export const BOTON_PRINCIPAL = clasesBoton({ variante: 'primario', tamano: 'lg', ancho: 'completo' });
export const BOTON_SECUNDARIO = clasesBoton({ variante: 'secundario', tamano: 'md' });

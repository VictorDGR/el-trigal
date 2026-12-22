/** Utilidades de la portada (SPEC-010), sin React para poder probarlas. */

/** Separa el título en antes / palabra destacada / después (sin distinguir mayúsculas). */
export function partirTitulo(titulo: string, destacado: string): { antes: string; destacado: string; despues: string } {
  const i = destacado ? titulo.toLowerCase().indexOf(destacado.toLowerCase()) : -1;
  if (i < 0) return { antes: titulo, destacado: '', despues: '' };
  return { antes: titulo.slice(0, i), destacado: titulo.slice(i, i + destacado.length), despues: titulo.slice(i + destacado.length) };
}

/** Qué ilustración usar según el nombre del tipo de pan. */
export function ilustracionPara(nombre: string): 'hamburguesa' | 'normal' {
  return /hamburgues/i.test(nombre) ? 'hamburguesa' : 'normal';
}

/** Enlace de WhatsApp con un saludo (el número ya viene como 591XXXXXXXX). */
export function enlaceWhatsApp(numero: string): string {
  return `https://wa.me/${numero}?text=${encodeURIComponent('Hola El Trigal, quiero consultar por el pan.')}`;
}

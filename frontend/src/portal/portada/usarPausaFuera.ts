import { useEffect, type RefObject } from 'react';

/** Marca el elemento con data-pausado cuando no se ve o la pestaña está oculta (pausa sus animaciones). */
export function usarPausaFuera(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let visible = true;
    const aplicar = () => el.toggleAttribute('data-pausado', !visible || document.hidden);
    const obs = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      aplicar();
    });
    obs.observe(el);
    document.addEventListener('visibilitychange', aplicar);
    return () => {
      obs.disconnect();
      document.removeEventListener('visibilitychange', aplicar);
    };
  }, [ref]);
}

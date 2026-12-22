import { useEffect, useRef, type CSSProperties, type PointerEvent } from 'react';
import { SvgGrano, SvgMiga, SvgPanHamburguesa, SvgPanNormal } from './ilustraciones';
import { MOVIMIENTO_REDUCIDO, PUNTERO_FINO, usarMedia } from './usarMedia';

type Particula = { k: 'harina' | 'grano' | 'miga'; x: number; y: number; s: number; dx: string; dy: string; rot: string; dur: string; d: string };

/** 10 partículas en 3 capas (lejos, medio, cerca). Profundidad = cuánto se mueve la capa con el cursor. */
const CAPAS: { prof: string; items: Particula[] }[] = [
  {
    prof: '-8px',
    items: [
      { k: 'harina', x: 12, y: 30, s: 8, dx: '6px', dy: '-10px', rot: '0deg', dur: '6s', d: '-1s' },
      { k: 'harina', x: 84, y: 22, s: 6, dx: '-8px', dy: '8px', rot: '0deg', dur: '7s', d: '-3s' },
      { k: 'harina', x: 80, y: 72, s: 7, dx: '5px', dy: '-12px', rot: '0deg', dur: '6.5s', d: '-2s' },
    ],
  },
  {
    prof: '14px',
    items: [
      { k: 'grano', x: 4, y: 56, s: 20, dx: '8px', dy: '-14px', rot: '28deg', dur: '5.5s', d: '-0.5s' },
      { k: 'miga', x: 88, y: 46, s: 14, dx: '-10px', dy: '10px', rot: '-40deg', dur: '5s', d: '-2.5s' },
      { k: 'grano', x: 68, y: 6, s: 18, dx: '-6px', dy: '12px', rot: '-22deg', dur: '6s', d: '-4s' },
      { k: 'miga', x: 20, y: 82, s: 12, dx: '10px', dy: '-8px', rot: '50deg', dur: '5.8s', d: '-1.5s' },
    ],
  },
  {
    prof: '26px',
    items: [
      { k: 'grano', x: 14, y: 8, s: 26, dx: '10px', dy: '10px', rot: '35deg', dur: '7s', d: '-2s' },
      { k: 'grano', x: 86, y: 80, s: 24, dx: '-12px', dy: '-10px', rot: '-30deg', dur: '6.5s', d: '-3.5s' },
      { k: 'miga', x: 52, y: 92, s: 13, dx: '8px', dy: '-12px', rot: '70deg', dur: '6s', d: '-0.8s' },
    ],
  },
];

const ESPERA_MIGAS_MS = 1200;

/**
 * Escena del hero (SPEC-010 §6.2): pan grande sobre halo dorado con partículas.
 * PC: se inclina hacia el cursor y suelta 3 migas. Celular: un toque da un rebote con migas; en reposo flota.
 * Sin librerías: variables CSS actualizadas con requestAnimationFrame + Web Animations para las migas.
 */
export function EscenaPan({
  ilustracion,
  fotoUrl,
  alt,
  fase,
  clave,
}: {
  ilustracion: 'normal' | 'hamburguesa';
  fotoUrl?: string;
  alt: string;
  fase: 'entra' | 'sale';
  clave: string | number;
}) {
  const reducido = usarMedia(MOVIMIENTO_REDUCIDO);
  const fino = usarMedia(PUNTERO_FINO);
  const escena = useRef<HTMLDivElement>(null);
  const pan = useRef<HTMLDivElement>(null);
  const migas = useRef<(HTMLSpanElement | null)[]>([]);
  const cuadro = useRef(0);
  const ultimaMiga = useRef(0);

  // Pausar animaciones fuera de pantalla o con la pestaña oculta.
  useEffect(() => {
    const el = escena.current;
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
      cancelAnimationFrame(cuadro.current);
    };
  }, []);

  function soltarMigas() {
    if (reducido) return;
    const ahora = performance.now();
    if (ahora - ultimaMiga.current < ESPERA_MIGAS_MS) return;
    ultimaMiga.current = ahora;
    migas.current.forEach((m, i) => {
      if (!m) return;
      const dx = (i - 1) * 34 + (Math.random() * 16 - 8);
      const dy = 90 + Math.random() * 40;
      const giro = Math.random() * 240 - 120;
      m.animate(
        [
          { transform: 'translate3d(0,0,0) rotate(0deg)', opacity: 1 },
          { transform: `translate3d(${dx * 0.4}px, -10px, 0) rotate(${giro * 0.3}deg)`, opacity: 1, offset: 0.25 },
          { transform: `translate3d(${dx}px, ${dy}px, 0) rotate(${giro}deg)`, opacity: 0 },
        ],
        { duration: 750 + i * 90, easing: 'cubic-bezier(0.45, 0, 0.85, 0.55)' },
      );
    });
  }

  function poner(vars: Record<string, string>) {
    cancelAnimationFrame(cuadro.current);
    cuadro.current = requestAnimationFrame(() => {
      const el = escena.current;
      if (!el) return;
      for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
    });
  }

  function alMover(e: PointerEvent<HTMLDivElement>) {
    if (reducido || !fino || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    escena.current?.setAttribute('data-siguiendo', '');
    poner({ '--rx': `${(-ny * 10).toFixed(2)}deg`, '--ry': `${(nx * 10).toFixed(2)}deg`, '--elev': '1', '--px': nx.toFixed(3), '--py': ny.toFixed(3) });
  }

  function alEntrar(e: PointerEvent<HTMLDivElement>) {
    if (reducido || !fino || e.pointerType !== 'mouse') return;
    if (pan.current) pan.current.style.willChange = 'transform';
    soltarMigas();
  }

  function alSalir() {
    escena.current?.removeAttribute('data-siguiendo');
    poner({ '--rx': '0deg', '--ry': '0deg', '--elev': '0', '--px': '0', '--py': '0' });
    if (pan.current) pan.current.style.willChange = '';
  }

  function alTocar(e: PointerEvent<HTMLDivElement>) {
    if (reducido || e.pointerType === 'mouse') return;
    pan.current?.animate(
      [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-14px) scale(1.04)', offset: 0.35 }, { transform: 'translateY(0) scale(1)' }],
      { duration: 480, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' },
    );
    ultimaMiga.current = 0;
    soltarMigas();
  }

  return (
    <div
      ref={escena}
      className="escena-pan relative mx-auto aspect-square w-full max-w-[min(86vw,460px)] touch-manipulation select-none"
      onPointerMove={alMover}
      onPointerEnter={alEntrar}
      onPointerLeave={alSalir}
      onPointerDown={alTocar}
    >
      {/* Halo dorado y disco */}
      <div
        aria-hidden="true"
        className="halo-pan absolute inset-[4%] rounded-full"
        style={{ background: 'radial-gradient(circle, var(--color-acento-suave) 0%, color-mix(in oklch, var(--color-acento) 40%, transparent) 52%, transparent 70%)' }}
      />
      <div aria-hidden="true" className="absolute inset-[17%] rounded-full bg-acento/30" />

      {/* Partículas */}
      {CAPAS.map((capa, i) => (
        <div key={i} aria-hidden="true" className="capa-particulas pointer-events-none absolute inset-0" style={{ '--prof': capa.prof } as CSSProperties}>
          {capa.items.map((p, j) => (
            <span
              key={j}
              className="particula"
              style={{ left: `${p.x}%`, top: `${p.y}%`, width: p.s, height: p.k === 'grano' ? p.s * 1.6 : p.s, '--dx': p.dx, '--dy': p.dy, '--rot': p.rot, '--dur': p.dur, '--retraso': p.d } as CSSProperties}
            >
              {p.k === 'grano' ? <SvgGrano className="h-full w-full" /> : p.k === 'miga' ? <SvgMiga className="h-full w-full" /> : <span className="block h-full w-full rounded-full bg-pan-claro opacity-80" />}
            </span>
          ))}
        </div>
      ))}

      {/* Sombra en el piso */}
      <div aria-hidden="true" className="pan-sombra absolute inset-x-[22%] bottom-[15%] h-[7%] rounded-[50%] bg-pan-oscuro blur-md" />

      {/* Pan: inclinación (cursor) → flotación (reposo) → entrada/salida (cambio de producto) */}
      <div ref={pan} className="pan-inclina absolute inset-[13%] flex items-center justify-center">
        <div className="pan-flota w-full">
          <div key={clave} className={fase === 'sale' ? 'pan-sale' : 'pan-entra'}>
            {fotoUrl ? (
              <img src={fotoUrl} alt={alt} width={600} height={475} fetchPriority="high" className="h-auto w-full object-contain drop-shadow-xl" draggable={false} />
            ) : ilustracion === 'hamburguesa' ? (
              <SvgPanHamburguesa className="h-auto w-full drop-shadow-xl" />
            ) : (
              <SvgPanNormal className="h-auto w-full drop-shadow-xl" />
            )}
          </div>
        </div>
      </div>

      {/* Migas que suelta el pan (nodos fijos, reutilizados) */}
      <div aria-hidden="true" className="migas pointer-events-none absolute left-1/2 top-[56%]">
        {[0, 1, 2].map((i) => (
          <span key={i} ref={(el) => void (migas.current[i] = el)} className="absolute block h-3.5 w-3.5 opacity-0">
            <SvgMiga className="h-full w-full" />
          </span>
        ))}
      </div>
    </div>
  );
}

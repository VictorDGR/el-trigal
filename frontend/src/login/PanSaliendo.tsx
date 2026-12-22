import { useEffect, useRef, type PointerEvent } from 'react';
import panSurtido from '../assets/pan-surtido.jpg';
import { MOVIMIENTO_REDUCIDO, PUNTERO_FINO, usarMedia } from '../portal/portada/usarMedia';
import { cx } from '../ui/cx';

/** Vapor que sube de los panes y motas de harina (posición y retraso de cada una). */
const VAPOR = [
  { left: '26%', retraso: '0s' },
  { left: '47%', retraso: '2.3s' },
  { left: '67%', retraso: '4.6s' },
];
const MOTAS = [
  { left: '12%', top: '58%', retraso: '0s' },
  { left: '34%', top: '70%', retraso: '3s' },
  { left: '57%', top: '62%', retraso: '5.5s' },
  { left: '78%', top: '68%', retraso: '1.5s' },
  { left: '90%', top: '52%', retraso: '7s' },
];
/** Inclinación máxima con el cursor (grados). */
const MAX_GRADOS = 7;

/**
 * Pan que "sale de la pantalla" (Etapa C): la foto en dos capas de profundidad.
 * - Fondo: la foto completa, más oscura, al fondo de la escena.
 * - Frente: la misma foto recortada a los panes (máscara suave), adelantada en Z: al entrar "sale" hacia
 *   quien mira con un pequeño rebote y desborda el marco. Vapor y harina van aún más adelante.
 * - PC (puntero fino): la escena se inclina hacia el cursor y las capas se separan (paralaje).
 * - Celular: flota sola, muy suave.
 * Solo transform y opacidad. Con "reducir movimiento" queda plana y quieta (index.css).
 */
export function PanSaliendo({ className }: { className?: string }) {
  const reducido = usarMedia(MOVIMIENTO_REDUCIDO);
  const fino = usarMedia(PUNTERO_FINO);
  const tarjeta = useRef<HTMLDivElement>(null);
  const objetivo = useRef({ x: 0, y: 0 });
  const actual = useRef({ x: 0, y: 0 });
  const cuadro = useRef<number | null>(null);

  // Suavizado del giro con requestAnimationFrame (sigue al cursor sin saltos; se detiene al llegar).
  function animar() {
    const a = actual.current;
    const o = objetivo.current;
    a.x += (o.x - a.x) * 0.12;
    a.y += (o.y - a.y) * 0.12;
    tarjeta.current?.style.setProperty('--giro-x', `${a.x.toFixed(2)}deg`);
    tarjeta.current?.style.setProperty('--giro-y', `${a.y.toFixed(2)}deg`);
    cuadro.current = Math.abs(o.x - a.x) + Math.abs(o.y - a.y) > 0.02 ? requestAnimationFrame(animar) : null;
  }
  function apuntar(x: number, y: number) {
    objetivo.current = { x, y };
    if (cuadro.current === null) cuadro.current = requestAnimationFrame(animar);
  }
  useEffect(() => () => {
    if (cuadro.current !== null) cancelAnimationFrame(cuadro.current);
  }, []);

  const interactivo = fino && !reducido;
  function alMover(e: PointerEvent<HTMLDivElement>) {
    if (!interactivo) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    apuntar(-py * MAX_GRADOS * 2, px * MAX_GRADOS * 2);
  }

  return (
    <div
      aria-hidden="true"
      className={cx('pan-escena relative w-full', interactivo && 'pan-escena-interactiva', className)}
      onPointerMove={alMover}
      onPointerLeave={() => interactivo && apuntar(0, 0)}
    >
      <div ref={tarjeta} className="pan-tarjeta absolute inset-0">
        <div className="pan-flotar absolute inset-0">
          {/* Fondo: la foto completa, al fondo */}
          <div className="pan-capa-fondo absolute inset-0 overflow-hidden rounded-ds-xl border border-oro/20 bg-noche-fondo shadow-[0_24px_60px_oklch(0%_0_0/0.5)]">
            <img src={panSurtido} alt="" draggable={false} className="h-full w-full object-cover brightness-[0.62] saturate-[0.85] select-none" />
            <div className="pan-calor absolute inset-0 bg-[radial-gradient(55%_50%_at_50%_68%,oklch(72%_0.15_65/0.35),transparent_70%)] mix-blend-screen" />
          </div>
          {/* Frente: los panes, adelantados (salen del marco) */}
          <img src={panSurtido} alt="" draggable={false} className="pan-capa-frente absolute inset-0 h-full w-full object-cover select-none" />
          {/* Vapor y harina: lo más cerca de quien mira */}
          <div className="pan-capa-aire pointer-events-none absolute inset-0">
            {VAPOR.map((v) => (
              <span key={v.left} className="pan-vapor absolute bottom-[38%] h-24 w-12 rounded-full bg-[oklch(97%_0.01_85/0.26)] blur-xl" style={{ left: v.left, animationDelay: v.retraso }} />
            ))}
            {MOTAS.map((m) => (
              <span key={m.left} className="pan-mota absolute h-1 w-1 rounded-full bg-[oklch(96%_0.03_85/0.85)]" style={{ left: m.left, top: m.top, animationDelay: m.retraso }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

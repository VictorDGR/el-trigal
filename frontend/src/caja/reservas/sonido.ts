/**
 * Sonido de aviso de reservas (SPEC-012 §4, R9): Web Audio, sin archivos ni librerías.
 * Los navegadores solo dejan sonar después de que la persona tocó la pantalla: se activa en el primer toque.
 */
const CLAVE = 'el-trigal.sonido-reservas';
let contexto: AudioContext | null = null;

export function sonidoActivado(): boolean {
  try {
    return localStorage.getItem(CLAVE) !== 'no';
  } catch {
    return true;
  }
}

export function guardarSonido(activo: boolean): void {
  try {
    localStorage.setItem(CLAVE, activo ? 'si' : 'no');
  } catch {
    /* sin almacenamiento */
  }
}

function obtenerContexto(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  contexto ??= new AudioContext();
  return contexto;
}

/** true si el navegador ya permite sonar (hubo un toque). */
export function sonidoPermitido(): boolean {
  return obtenerContexto()?.state === 'running';
}

/** Llamar en un toque o clic: habilita el sonido para el resto de la sesión. */
export async function desbloquearSonido(): Promise<boolean> {
  const c = obtenerContexto();
  if (!c) return false;
  if (c.state !== 'running') await c.resume().catch(() => undefined);
  return c.state === 'running';
}

/** Dos notas cortas, suaves y claras (~0,35 s). */
export function sonarAviso(): void {
  const c = obtenerContexto();
  if (!c || c.state !== 'running') return;
  const ahora = c.currentTime;
  [
    { f: 880, t: 0 },
    { f: 1320, t: 0.16 },
  ].forEach(({ f, t }) => {
    const osc = c.createOscillator();
    const vol = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    vol.gain.setValueAtTime(0.0001, ahora + t);
    vol.gain.exponentialRampToValueAtTime(0.25, ahora + t + 0.02);
    vol.gain.exponentialRampToValueAtTime(0.0001, ahora + t + 0.18);
    osc.connect(vol).connect(c.destination);
    osc.start(ahora + t);
    osc.stop(ahora + t + 0.2);
  });
}

export function vibrar(): void {
  try {
    navigator.vibrate?.([120, 80, 120]);
  } catch {
    /* no todos los celulares lo permiten */
  }
}

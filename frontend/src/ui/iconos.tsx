/** Íconos propios y simples (SPEC-008 §3: sin librerías de íconos). Decorativos: aria-hidden. */
type P = { className?: string };
const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export function IconoPanNormal({ className = 'h-8 w-8' }: P) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M5 20c-1.5-6 4-12 11-12s12.5 6 11 12c-.6 2.4-2.8 4-5.3 4H10.3C7.8 24 5.6 22.4 5 20Z" fill="var(--color-acento-suave)" stroke="currentColor" strokeWidth="1.8" />
      <path d="M11 13.5l2.5 5M15.5 12l2.5 5.5M20 12.5l2.5 5" {...base} />
    </svg>
  );
}

export function IconoHamburguesa({ className = 'h-8 w-8' }: P) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M5 16c0-5 5-8.5 11-8.5S27 11 27 16H5Z" fill="var(--color-acento-suave)" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M5.5 19.5h21c0 2.5-2 4.5-4.5 4.5H10c-2.5 0-4.5-2-4.5-4.5Z" fill="var(--color-acento-suave)" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 11.5h.01M16 10.5h.01M20 11.5h.01" {...base} strokeWidth="2.4" />
    </svg>
  );
}

export function IconoAmbos({ className = 'h-8 w-8' }: P) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M3 21c-1-4 2.5-8 7.5-8s8.5 4 7.5 8c-.4 1.6-1.9 2.7-3.6 2.7H6.6C4.9 23.7 3.4 22.6 3 21Z" fill="var(--color-acento-suave)" stroke="currentColor" strokeWidth="1.6" />
      <path d="M16 15c0-3.5 3.5-6 8-6s8 2.5 8 6H16Z" fill="var(--color-acento-suave)" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

/** animado: el trazo se dibuja (confirmación de venta). */
export function IconoCheck({ className = 'h-5 w-5', animado = false }: P & { animado?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" {...base} strokeWidth="2.6" pathLength={1} strokeDasharray={animado ? 1 : undefined} className={animado ? 'animate-trazo' : undefined} />
    </svg>
  );
}

export function IconoBorrar({ className = 'h-7 w-7' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7 6-7Z" {...base} />
      <path d="M12 9.5l5 5M17 9.5l-5 5" {...base} />
    </svg>
  );
}

export function IconoUsuario({ className = 'h-5 w-5' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="8.5" r="3.5" {...base} />
      <path d="M5 19.5c1.2-3.3 3.8-5 7-5s5.8 1.7 7 5" {...base} />
    </svg>
  );
}

export function IconoBilletes({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="3" y="6.5" width="18" height="11" rx="2" {...base} />
      <circle cx="12" cy="12" r="2.5" {...base} />
    </svg>
  );
}

export function IconoQr({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="4" y="4" width="6" height="6" rx="1" {...base} />
      <rect x="14" y="4" width="6" height="6" rx="1" {...base} />
      <rect x="4" y="14" width="6" height="6" rx="1" {...base} />
      <path d="M14 14h2v2M20 14v.01M18 18h2v2M14 20h2" {...base} />
    </svg>
  );
}

export function IconoCaja({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="3.5" y="11" width="17" height="9" rx="2" {...base} />
      <path d="M7 11V5.5h10V11M9.5 8h5M7.5 15.5h.01M12 15.5h.01M16.5 15.5h.01" {...base} />
    </svg>
  );
}

export function IconoLista({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01" {...base} strokeWidth="2" />
    </svg>
  );
}

export function IconoPersonas({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="9" cy="8.5" r="3" {...base} />
      <path d="M3.5 19c1-3 3-4.5 5.5-4.5s4.5 1.5 5.5 4.5M16 6a3 3 0 0 1 0 5.5M17.5 14.6c1.6.6 2.6 2 3 4.4" {...base} />
    </svg>
  );
}

export function IconoCarro({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="5" y="3.5" width="14" height="14" rx="1.5" {...base} />
      <path d="M5 8.2h14M5 12.8h14M8 20.5h.01M16 20.5h.01" {...base} strokeWidth="2.2" />
    </svg>
  );
}

export function IconoCasa({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M4 11.5 12 5l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-5h-6v5H5.5A1.5 1.5 0 0 1 4 19v-7.5Z" {...base} />
    </svg>
  );
}

export function IconoGrafico({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M4 20h16M7 16v-4M12 16V8M17 16v-6" {...base} strokeWidth="2.2" />
    </svg>
  );
}

export function IconoDeshacer({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M9 7 5 11l4 4M5 11h9.5a4.5 4.5 0 0 1 0 9H12" {...base} />
    </svg>
  );
}

export function IconoReloj({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8" {...base} />
      <path d="M12 8v4.5l3 1.8" {...base} />
    </svg>
  );
}

export function IconoCandado({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" {...base} />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" {...base} />
    </svg>
  );
}

// ---- SPEC-010 (portada) ----

export function IconoTienda({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M4 9.5 5.5 4h13L20 9.5" {...base} />
      <path d="M4 9.5c0 1.4 1.1 2.5 2.7 2.5s2.6-1.1 2.6-2.5c0 1.4 1.1 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1 2.5 2.6 2.5S20 10.9 20 9.5" {...base} />
      <path d="M5.5 12v8h13v-8M10 20v-4.5h4V20" {...base} />
    </svg>
  );
}

export function IconoLlama({ className = 'h-5 w-5' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M12 3c.5 3.5 4.5 5.5 4.5 10a4.5 4.5 0 0 1-9 0c0-2 1-3.4 2-4.5.3 1.6 1.2 2.5 2.2 2.8C11 9 11.2 6 12 3Z" {...base} />
    </svg>
  );
}

export function IconoCelular({ className = 'h-5 w-5' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="7" y="3" width="10" height="18" rx="2.5" {...base} />
      <path d="M11 17.5h2" {...base} />
    </svg>
  );
}

/** Globo de conversación (genérico; el texto del botón dice "WhatsApp"). */
export function IconoMensaje({ className = 'h-5 w-5' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M4.5 19.5l1.2-3.6A7.5 7.5 0 1 1 8.6 18.6Z" {...base} />
      <path d="M9 10.5h6M9 13.5h4" {...base} />
    </svg>
  );
}

export function IconoMenu({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" {...base} />
    </svg>
  );
}

export function IconoEnviar({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M4 12 20 4l-4 16-4.5-6.5L4 12Z" {...base} />
      <path d="M11.5 13.5 20 4" {...base} />
    </svg>
  );
}

export function IconoCandadoDia({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="4" y="5.5" width="16" height="14" rx="2" {...base} />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M9 14.5l2 2 4-4" {...base} />
    </svg>
  );
}

export function IconoCalendario({ className = 'h-6 w-6' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="4" y="5.5" width="16" height="14" rx="2" {...base} />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M8 14h3" {...base} />
    </svg>
  );
}

/** SPEC-015: sincronizar (dos flechas en círculo). */
export function IconoSincronizar({ className = 'h-5 w-5' }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M19.5 12a7.5 7.5 0 0 1-12.9 5.2M4.5 12a7.5 7.5 0 0 1 12.9-5.2" {...base} />
      <path d="M17.6 3.5v3.4h-3.4M6.4 20.5v-3.4h3.4" {...base} />
    </svg>
  );
}

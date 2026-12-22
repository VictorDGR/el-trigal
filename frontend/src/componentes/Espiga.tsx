/** Ícono de espiga de trigo (SVG propio, sin librerías). */
export function Espiga({ className = 'h-8 w-8', tono = 'cafe' }: { className?: string; tono?: 'cafe' | 'oro' }) {
  // Etapa C: en el tema noche la espiga es toda dorada
  const tallo = tono === 'oro' ? 'var(--color-oro-intenso)' : 'var(--color-primario)';
  const grano = tono === 'oro' ? 'var(--color-oro)' : 'var(--color-acento)';
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M8 29 L22 7" stroke={tallo} strokeWidth="2" strokeLinecap="round" fill="none" />
      {[0, 1, 2, 3].map((i) => {
        const x = 11 + i * 3;
        const y = 24 - i * 4.6;
        return (
          <g key={i} fill={grano}>
            <ellipse cx={x - 3.2} cy={y - 1.2} rx="2.1" ry="4" transform={`rotate(-62 ${x - 3.2} ${y - 1.2})`} />
            <ellipse cx={x + 1.6} cy={y + 1.6} rx="2.1" ry="4" transform={`rotate(-2 ${x + 1.6} ${y + 1.6})`} />
          </g>
        );
      })}
      <ellipse cx="23" cy="5.5" rx="2" ry="3.6" transform="rotate(33 23 5.5)" fill={grano} />
    </svg>
  );
}

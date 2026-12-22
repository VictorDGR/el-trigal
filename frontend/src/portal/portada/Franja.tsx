import { Fragment, useRef } from 'react';
import { usarPausaFuera } from './usarPausaFuera';

/** Franja que se desliza en bucle (SPEC-010 §6.2, punto 3). La copia que cierra el bucle es decorativa. */
export function Franja({ frases }: { frases: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  usarPausaFuera(ref);
  const tira = (copia: boolean) => (
    <ul className={copia ? 'copia flex shrink-0 items-center' : 'flex shrink-0 items-center'} aria-hidden={copia || undefined}>
      {[...frases, ...frases].map((f, i) => (
        <Fragment key={i}>
          <li className="px-5 text-lg font-extrabold tracking-[0.12em] whitespace-nowrap uppercase sm:text-xl">{f}</li>
          <li aria-hidden="true" className="text-2xl text-acento">
            ·
          </li>
        </Fragment>
      ))}
    </ul>
  );
  return (
    <div ref={ref} className="franja relative overflow-hidden border-y border-primario-presionado bg-primario py-4 text-sobre-primario" aria-label="Lo que nos distingue">
      <div className="pista flex w-max">
        {tira(false)}
        {tira(true)}
      </div>
    </div>
  );
}

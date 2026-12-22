import { useState } from 'react';
import { diaSemanaNegocio, NOMBRES_DIAS, type FotoNegocioApi, type NegocioPublicoApi } from '@el-trigal/shared';
import { clasesBoton } from '../../ui/Boton';
import { cx } from '../../ui/cx';
import { IconoMensaje } from '../../ui/iconos';
import { Modal } from '../../ui/Modal';
import { enlaceWhatsApp } from './texto';

/** Sobre El Trigal (SPEC-010 §6.2, punto 7): historia, galería, dirección, horario y WhatsApp. */
export function Nosotros({ negocio }: { negocio: NegocioPublicoApi }) {
  const galeria = negocio.fotos.filter((f) => f.categoria === 'LOCAL');
  const [ampliada, setAmpliada] = useState<FotoNegocioApi | null>(null);
  const hoy = diaSemanaNegocio();

  return (
    <section id="nosotros" aria-labelledby="titulo-nosotros" className="bg-superficie-hundida/60">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:py-20 lg:grid-cols-[1.2fr_1fr]">
        <div className="flex flex-col gap-5">
          <p className="text-sm font-bold tracking-[0.14em] text-acento-texto uppercase">Nosotros</p>
          <h2 id="titulo-nosotros" className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Sobre El Trigal
          </h2>
          {negocio.historia && <p className="text-lg leading-relaxed whitespace-pre-line">{negocio.historia}</p>}
          {negocio.direccion && (
            <p className="text-lg">
              <span className="font-semibold">Dirección:</span> {negocio.direccion}
            </p>
          )}
          <div className="flex flex-col gap-3 sm:flex-row">
            {negocio.enlaceMaps && (
              <a href={negocio.enlaceMaps} target="_blank" rel="noopener noreferrer" className={clasesBoton({ variante: 'secundario', tamano: 'lg' })}>
                Cómo llegar
              </a>
            )}
            {negocio.whatsapp && (
              <a href={enlaceWhatsApp(negocio.whatsapp)} target="_blank" rel="noopener noreferrer" className={clasesBoton({ tamano: 'lg' })}>
                <IconoMensaje />
                Escríbenos por WhatsApp
              </a>
            )}
          </div>
        </div>

        <div className="rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-md">
          <h3 className="mb-3 text-xl font-bold">Horario</h3>
          <table className="w-full text-base">
            <caption className="sr-only">Horario de atención por día</caption>
            <tbody>
              {negocio.horario.map((d) => (
                <tr key={d.dia} className={cx('border-b border-borde last:border-0', d.dia === hoy && 'bg-acento-suave font-bold')}>
                  <th scope="row" className="py-2.5 pl-2 text-left font-semibold">
                    {NOMBRES_DIAS[d.dia - 1]}
                    {d.dia === hoy && <span className="ml-2 text-sm font-semibold text-acento-texto">Hoy</span>}
                  </th>
                  <td className="py-2.5 pr-2 text-right tabular-nums">{d.abierto ? `${d.abre}–${d.cierra}` : 'Cerrado'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {galeria.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-2 lg:grid-cols-4" aria-label="Fotos del local">
            {galeria.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => setAmpliada(f)} className="ds-mueve block w-full overflow-hidden rounded-ds-lg shadow-ds-sm transition-transform duration-200 ease-entrada hover:scale-[1.02]" aria-label={`Ampliar: ${f.textoAlternativo}`}>
                  <img src={f.url} alt={f.textoAlternativo} width={f.ancho} height={f.alto} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal abierto={!!ampliada} onCerrar={() => setAmpliada(null)} titulo={ampliada?.textoAlternativo ?? ''} ancho="lg">
        {ampliada && (
          <figure className="flex flex-col gap-2">
            <img src={ampliada.url} alt={ampliada.textoAlternativo} width={ampliada.ancho} height={ampliada.alto} className="max-h-[70dvh] w-full rounded-ds-md object-contain" />
            <figcaption className="text-base text-texto-suave">{ampliada.textoAlternativo}</figcaption>
          </figure>
        )}
      </Modal>
    </section>
  );
}

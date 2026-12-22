import { etiquetaVendaje, formatearBs, formatearHora, textoDisponible, type NegocioPublicoApi } from '@el-trigal/shared';
import { mensajeDeError } from '../../api/cliente';
import { Aviso } from '../../componentes/Aviso';
import { Badge } from '../../ui/Badge';
import { Boton } from '../../ui/Boton';
import { IconoCheck } from '../../ui/iconos';
import { Skeleton } from '../../ui/Skeleton';
import { SvgPanHamburguesa, SvgPanNormal } from './ilustraciones';
import { ilustracionPara } from './texto';
import { usarPan } from './Hero';

/** "Hay pan ahora" (SPEC-010 §6.2, punto 4): una tarjeta por tipo con el disponible aproximado. */
export function HayPan({ negocio }: { negocio: NegocioPublicoApi }) {
  const pan = usarPan();
  return (
    <section id="pan" aria-labelledby="titulo-pan" className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
      <div className="mb-8 flex flex-col gap-2">
        <p className="text-sm font-bold tracking-[0.14em] text-acento-texto uppercase">Nuestro pan</p>
        <h2 id="titulo-pan" className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          Hay pan ahora
        </h2>
        <p className="max-w-2xl text-lg text-texto-suave">Precio y yapa de hoy, y cuánto pan queda aproximadamente.</p>
      </div>

      {pan.isPending && (
        <div className="grid gap-5 sm:grid-cols-2">
          <Skeleton className="h-80 rounded-ds-xl" />
          <Skeleton className="h-80 rounded-ds-xl" />
        </div>
      )}
      {pan.isError && (
        <div className="flex flex-col items-start gap-3">
          <Aviso tipo="error">No pudimos cargar la información. Revisa tu conexión. ({mensajeDeError(pan.error)})</Aviso>
          <Boton variante="secundario" onClick={() => void pan.refetch()}>
            Reintentar
          </Boton>
        </div>
      )}
      {pan.data && (
        <>
          <ul className="grid gap-5 sm:grid-cols-2">
            {pan.data.tipos.map((t) => {
              const foto = negocio.fotos.find((f) => f.categoria === 'PAN' && f.tipoPanId === t.id);
              const hay = t.disponibleAprox !== null;
              return (
                <li key={t.id} className="flex flex-col overflow-hidden rounded-ds-xl border border-borde bg-superficie shadow-ds-md">
                  <div className="relative flex aspect-[16/10] items-center justify-center overflow-hidden bg-acento-suave">
                    <div aria-hidden="true" className="absolute inset-[12%] rounded-full" style={{ background: 'radial-gradient(circle, color-mix(in oklch, var(--color-acento) 35%, transparent) 0%, transparent 70%)' }} />
                    {foto ? (
                      <img src={foto.url} alt={foto.textoAlternativo} width={foto.ancho} height={foto.alto} loading="lazy" className="relative h-full w-full object-cover" />
                    ) : ilustracionPara(t.nombre) === 'hamburguesa' ? (
                      <SvgPanHamburguesa className="relative w-[62%] drop-shadow-lg" />
                    ) : (
                      <SvgPanNormal className="relative w-[62%] drop-shadow-lg" />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-2xl font-bold">{t.nombre}</h3>
                      <p className="text-xl font-bold tabular-nums">
                        {formatearBs(t.precioCentavos)} <span className="text-base font-semibold text-texto-suave">c/u</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge tono="acento">{etiquetaVendaje(t.vendajePorcentaje, t.umbralVendajeCentavos)}</Badge>
                      <Badge tono={hay ? 'exito' : 'neutro'} icono={hay ? <IconoCheck className="h-4 w-4" /> : undefined}>
                        {textoDisponible(t.disponibleAprox)}
                      </Badge>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-sm text-texto-suave">Aproximado, sujeto a confirmación en mostrador · Actualizado {formatearHora(pan.data.actualizadoEn)}</p>
        </>
      )}
    </section>
  );
}

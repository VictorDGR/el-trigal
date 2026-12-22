import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  etiquetaVendaje,
  formatearBs,
  NEGOCIO_POR_DEFECTO,
  textoHorarioHoy,
  type NegocioPublicoApi,
  type PanesPublicosApi,
} from '@el-trigal/shared';
import { pedir } from '../../api/cliente';
import { useSesion } from '../../sesion/SesionProvider';
import { Badge } from '../../ui/Badge';
import { clasesBoton } from '../../ui/Boton';
import { IconoCelular, IconoLlama, IconoMensaje, IconoReloj } from '../../ui/iconos';
import { SelectorSegmentado } from '../../ui/Selector';
import { Skeleton } from '../../ui/Skeleton';
import { Espiga } from '../../componentes/Espiga';
import { EscenaPan } from './EscenaPan';
import { SvgEspigaGrande } from './ilustraciones';
import { enlaceWhatsApp, ilustracionPara, partirTitulo } from './texto';
import { MOVIMIENTO_REDUCIDO, usarMedia } from './usarMedia';

export const CLAVE_NEGOCIO = ['publico', 'negocio'] as const;
export const CLAVE_PAN = ['publico', 'pan'] as const;
const NEGOCIO_INICIAL: NegocioPublicoApi = { ...NEGOCIO_POR_DEFECTO, fotos: [] };

export function usarNegocio() {
  return useQuery({
    queryKey: CLAVE_NEGOCIO,
    queryFn: () => pedir<NegocioPublicoApi>('/publico/negocio', { conSesion: false }),
    placeholderData: NEGOCIO_INICIAL,
    staleTime: 5 * 60_000,
  });
}

export function usarPan() {
  return useQuery({
    queryKey: CLAVE_PAN,
    queryFn: () => pedir<PanesPublicosApi>('/publico/pan', { conSesion: false }),
    refetchInterval: 60_000, // TanStack lo pausa con la pestaña oculta
  });
}

/** Hero de la portada (SPEC-010 §6.2, punto 2). */
export function Hero() {
  const { usuario } = useSesion();
  const negocio = usarNegocio().data ?? NEGOCIO_INICIAL;
  const pan = usarPan();
  const reducido = usarMedia(MOVIMIENTO_REDUCIDO);
  const tipos = pan.data?.tipos ?? [];

  const [elegido, setElegido] = useState<number | null>(null);
  const [mostrado, setMostrado] = useState<number | null>(null);
  const [fase, setFase] = useState<'entra' | 'sale'>('entra');
  const espera = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(espera.current), []);

  // Al llegar los tipos, elegir el primero.
  const primero = tipos[0]?.id ?? null;
  const actualId = elegido ?? primero;
  const mostradoId = mostrado ?? primero;
  const actual = tipos.find((t) => t.id === actualId) ?? null;
  const enEscena = tipos.find((t) => t.id === mostradoId) ?? null;

  function cambiar(id: string) {
    const nuevo = Number(id);
    if (nuevo === actualId) return;
    setElegido(nuevo);
    setFase('sale');
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(
      () => {
        setMostrado(nuevo);
        setFase('entra');
      },
      reducido ? 150 : 180,
    );
  }

  const titulo = partirTitulo(negocio.heroTitulo, negocio.heroDestacado);
  const foto = enEscena ? negocio.fotos.find((f) => f.categoria === 'PAN' && f.tipoPanId === enEscena.id) : undefined;
  const reservar = usuario?.rol === 'CLIENTE' ? '/portal/reservar' : '/portal/entrar';
  const retraso = (ms: number) => ({ animationDelay: `${ms}ms` });

  return (
    <section id="inicio" className="relative isolate overflow-hidden" aria-labelledby="titulo-hero">
      {/* Fondo: textura de harina + brillo dorado detrás del pan + espigas grandes */}
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <div
          className="absolute inset-0 opacity-60"
          style={{
            backgroundImage: 'radial-gradient(var(--color-borde) 1.2px, transparent 1.4px)',
            backgroundSize: '22px 22px',
            maskImage: 'radial-gradient(ellipse at 70% 40%, black 0%, transparent 70%)',
          }}
        />
        <div className="absolute top-[30%] right-[-20%] h-[70vmin] w-[70vmin] rounded-full bg-acento-suave blur-3xl lg:right-[5%] lg:top-[15%]" />
        <SvgEspigaGrande className="absolute -left-6 top-24 h-64 w-20 -rotate-12 text-acento/20" />
        <SvgEspigaGrande className="absolute right-4 bottom-6 hidden h-48 w-16 rotate-[18deg] text-acento/20 lg:block" />
      </div>

      <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 pt-24 pb-14 sm:pt-28 lg:min-h-[min(100dvh,56rem)] lg:grid-cols-[1.05fr_1fr] lg:gap-10 lg:pb-20">
        {/* Texto */}
        <div className="flex flex-col items-start gap-5">
          <span className="animate-entrar inline-flex min-h-9 items-center gap-2 rounded-full border border-borde bg-superficie/80 px-3 text-sm font-semibold text-texto-suave shadow-ds-sm backdrop-blur">
            <Espiga className="h-5 w-5" />
            Panadería · Potosí
          </span>
          <h1 id="titulo-hero" className="animate-entrar text-[clamp(2.5rem,7vw,4.5rem)] leading-[1.02] font-extrabold tracking-tight text-balance" style={retraso(60)}>
            {titulo.antes}
            {titulo.destacado && (
              <span className="relative inline-block text-acento-texto">
                {titulo.destacado}
                <svg aria-hidden="true" viewBox="0 0 200 20" preserveAspectRatio="none" className="trazo-destacado absolute -bottom-[0.12em] left-0 h-[0.22em] w-full text-acento">
                  <path d="M4 15 C 55 3, 145 3, 196 12" pathLength="1" stroke="currentColor" strokeWidth="7" fill="none" strokeLinecap="round" />
                </svg>
              </span>
            )}
            {titulo.despues}
          </h1>
          <p className="animate-entrar max-w-xl text-lg text-texto-suave sm:text-xl" style={retraso(120)}>
            {negocio.heroSubtitulo}
          </p>
          <div className="animate-entrar flex w-full flex-col gap-3 sm:w-auto sm:flex-row" style={retraso(180)}>
            {reservar.startsWith('#') ? (
              <a href={reservar} className={clasesBoton({ tamano: 'lg' })}>
                Reservar pan
              </a>
            ) : (
              <Link to={reservar} className={clasesBoton({ tamano: 'lg' })}>
                Reservar pan
              </Link>
            )}
            {negocio.whatsapp && (
              <a href={enlaceWhatsApp(negocio.whatsapp)} target="_blank" rel="noopener noreferrer" className={clasesBoton({ variante: 'secundario', tamano: 'lg' })}>
                <IconoMensaje />
                Escríbenos por WhatsApp
              </a>
            )}
          </div>
          <ul className="animate-entrar flex flex-wrap gap-2" style={retraso(240)} aria-label="Datos rápidos">
            {[
              { icono: <IconoLlama />, texto: 'Recién horneado' },
              { icono: <IconoCelular />, texto: 'Reserva desde tu celular' },
              { icono: <IconoReloj className="h-5 w-5" />, texto: textoHorarioHoy(negocio.horario) },
            ].map((d) => (
              <li key={d.texto} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-borde bg-superficie/85 px-3.5 text-sm font-semibold shadow-ds-sm">
                <span className="text-acento-texto">{d.icono}</span>
                {d.texto}
              </li>
            ))}
          </ul>
        </div>

        {/* Pan */}
        <div className="animate-entrar flex flex-col items-center gap-4" style={retraso(200)}>
          <EscenaPan
            ilustracion={ilustracionPara(enEscena?.nombre ?? '')}
            fotoUrl={foto?.url}
            alt={foto?.textoAlternativo ?? enEscena?.nombre ?? 'Pan recién horneado'}
            fase={fase}
            clave={mostradoId ?? 'inicial'}
          />
          <div className="w-full max-w-sm">
            {pan.isPending ? (
              <Skeleton className="h-12 rounded-ds-md" />
            ) : tipos.length > 1 ? (
              <SelectorSegmentado
                etiqueta="Elige el pan"
                valor={actualId === null ? null : String(actualId)}
                onCambiar={cambiar}
                opciones={tipos.map((t) => ({ valor: String(t.id), texto: t.nombre.replace(/^Pan\s+/i, '').replace(/^\w/, (l) => l.toUpperCase()) }))}
              />
            ) : null}
          </div>
          {actual && (
            <div key={actual.id} className="animate-cifra flex flex-col items-center gap-2 text-center" aria-live="polite">
              <p className="text-2xl font-bold">
                {actual.nombre} <span className="font-semibold text-texto-suave">· {formatearBs(actual.precioCentavos)} c/u</span>
              </p>
              <Badge tono="acento">{etiquetaVendaje(actual.vendajePorcentaje, actual.umbralVendajeCentavos)}</Badge>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

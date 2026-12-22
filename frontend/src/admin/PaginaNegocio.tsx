import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ConfiguracionNegocioSchema,
  formatearWhatsApp,
  normalizarCelular,
  NOMBRES_DIAS,
  type DiaHorario,
  type FotoNegocioApi,
  type NegocioPublicoApi,
  type PanesPublicosApi,
} from '@el-trigal/shared';
import { enviarBinario, mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { Boton, clasesBoton } from '../ui/Boton';
import { Campo, clasesEntrada } from '../ui/Campo';
import { cx } from '../ui/cx';
import { IconoCheck } from '../ui/iconos';
import { Modal, ModalConfirmar } from '../ui/Modal';
import { Skeleton } from '../ui/Skeleton';
import { CLAVE_NEGOCIO } from '../portal/portada/Hero';
import { partirTitulo } from '../portal/portada/texto';
import { SvgPanHamburguesa, SvgPanNormal } from '../portal/portada/ilustraciones';
import { ilustracionPara } from '../portal/portada/texto';
import { optimizarImagen, type ImagenOptimizada } from './optimizarImagen';

type Negocio = NegocioPublicoApi & { actualizadoEn: string | null };
const CLAVE = ['negocio', 'admin'] as const;

/** Admin → Página del negocio (SPEC-010 §6.4): textos, franja, historia, contacto, horario y fotos. */
export function PaginaNegocio() {
  const negocio = useQuery({ queryKey: CLAVE, queryFn: () => pedir<Negocio>('/negocio') });
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="animate-entrar text-3xl font-bold">Página del negocio</h1>
        <a href="/portal" target="_blank" rel="noopener" className={clasesBoton({ variante: 'secundario' })}>
          Ver página ↗
        </a>
      </div>
      {negocio.isPending && <Skeleton className="h-96 rounded-ds-xl" />}
      {negocio.isError && <Aviso tipo="error">{mensajeDeError(negocio.error)}</Aviso>}
      {negocio.data && (
        <>
          <FormTextos inicial={negocio.data} />
          <Fotos fotos={negocio.data.fotos} />
        </>
      )}
    </section>
  );
}

function Seccion({ titulo, children, ayuda }: { titulo: string; children: ReactNode; ayuda?: string }) {
  return (
    <div className="flex flex-col gap-4 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm">
      <div>
        <h2 className="text-xl font-semibold">{titulo}</h2>
        {ayuda && <p className="text-sm text-texto-suave">{ayuda}</p>}
      </div>
      {children}
    </div>
  );
}

function FormTextos({ inicial }: { inicial: Negocio }) {
  const qc = useQueryClient();
  const [titulo, setTitulo] = useState(inicial.heroTitulo);
  const [destacado, setDestacado] = useState(inicial.heroDestacado);
  const [subtitulo, setSubtitulo] = useState(inicial.heroSubtitulo);
  const [franja, setFranja] = useState<string[]>(inicial.franja);
  const [historia, setHistoria] = useState(inicial.historia);
  const [whatsapp, setWhatsapp] = useState(inicial.whatsapp ? formatearWhatsApp(inicial.whatsapp) : '');
  const [direccion, setDireccion] = useState(inicial.direccion ?? '');
  const [maps, setMaps] = useState(inicial.enlaceMaps ?? '');
  const [horario, setHorario] = useState<DiaHorario[]>(inicial.horario);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const espera = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(espera.current), []);

  const guardar = useMutation({
    mutationFn: (d: unknown) => pedir<Negocio>('/negocio', { metodo: 'PUT', cuerpo: d }),
    onSuccess: (r) => {
      qc.setQueryData(CLAVE, r);
      void qc.invalidateQueries({ queryKey: CLAVE_NEGOCIO });
      setGuardado(true);
      window.clearTimeout(espera.current);
      espera.current = window.setTimeout(() => setGuardado(false), 1200);
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  function enviar() {
    setError(null);
    const r = ConfiguracionNegocioSchema.safeParse({
      heroTitulo: titulo,
      heroDestacado: destacado,
      heroSubtitulo: subtitulo,
      historia,
      direccion: direccion || null,
      enlaceMaps: maps || null,
      whatsapp: whatsapp || null,
      franja: franja.map((f) => f.trim()).filter(Boolean),
      horario,
    });
    if (!r.success) {
      setError(r.error.issues[0]?.message ?? 'Revisa los datos');
      return;
    }
    guardar.mutate(r.data);
  }

  const vista = partirTitulo(titulo, destacado);
  const mover = (i: number, d: -1 | 1) =>
    setFranja((f) => {
      const n = [...f];
      const j = i + d;
      if (j < 0 || j >= n.length) return f;
      [n[i], n[j]] = [n[j]!, n[i]!];
      return n;
    });
  const cambiarDia = (dia: number, c: Partial<DiaHorario>) => setHorario((h) => h.map((x) => (x.dia === dia ? { ...x, ...c } : x)));

  return (
    <div className="flex flex-col gap-5">
      <Seccion titulo="Portada" ayuda="El título grande del inicio. La palabra destacada va en dorado.">
        <Campo etiqueta="Título (10 a 80 caracteres)">
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={80} className={clasesEntrada} />
        </Campo>
        <Campo etiqueta="Palabra destacada (debe estar dentro del título)">
          <input value={destacado} onChange={(e) => setDestacado(e.target.value)} maxLength={40} className={clasesEntrada} />
        </Campo>
        <div className="rounded-ds-md bg-fondo p-4" aria-label="Vista previa del título">
          <p className="text-sm text-texto-suave">Vista previa</p>
          <p className="text-2xl font-extrabold tracking-tight text-balance">
            {vista.antes}
            <span className="text-acento-texto">{vista.destacado}</span>
            {vista.despues}
          </p>
        </div>
        <Campo etiqueta="Subtítulo (10 a 160 caracteres)">
          <textarea value={subtitulo} onChange={(e) => setSubtitulo(e.target.value)} maxLength={160} rows={2} className={`${clasesEntrada} py-3`} />
        </Campo>
      </Seccion>

      <Seccion titulo="Franja" ayuda="Frases que se deslizan debajo del inicio (de 2 a 8).">
        <ul className="flex flex-col gap-2">
          {franja.map((f, i) => (
            <li key={i} className="flex items-center gap-2">
              <input value={f} onChange={(e) => setFranja((x) => x.map((y, k) => (k === i ? e.target.value : y)))} maxLength={40} aria-label={`Frase ${i + 1}`} className={clasesEntrada} />
              <Boton variante="fantasma" aria-label={`Subir frase ${i + 1}`} onClick={() => mover(i, -1)} disabled={i === 0} className="w-12 px-0">
                ↑
              </Boton>
              <Boton variante="fantasma" aria-label={`Bajar frase ${i + 1}`} onClick={() => mover(i, 1)} disabled={i === franja.length - 1} className="w-12 px-0">
                ↓
              </Boton>
              <Boton variante="fantasma" aria-label={`Quitar frase ${i + 1}`} onClick={() => setFranja((x) => x.filter((_, k) => k !== i))} disabled={franja.length <= 2} className="w-12 px-0">
                ✕
              </Boton>
            </li>
          ))}
        </ul>
        <div>
          <Boton variante="secundario" onClick={() => setFranja((x) => [...x, ''])} disabled={franja.length >= 8}>
            + Agregar frase
          </Boton>
        </div>
      </Seccion>

      <Seccion titulo="Historia">
        <Campo etiqueta={`Historia (${historia.length}/1200)`}>
          <textarea value={historia} onChange={(e) => setHistoria(e.target.value)} maxLength={1200} rows={5} className={`${clasesEntrada} py-3`} />
        </Campo>
      </Seccion>

      <Seccion titulo="Contacto">
        <Campo etiqueta="WhatsApp" ayuda="Celular de Bolivia; puedes poner +591">
          <input
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            onBlur={() => {
              const n = normalizarCelular(whatsapp);
              if (n) setWhatsapp(formatearWhatsApp(`591${n}`));
            }}
            inputMode="tel"
            placeholder="+591 7389 1331"
            className={clasesEntrada}
          />
        </Campo>
        <Campo etiqueta="Dirección">
          <input value={direccion} onChange={(e) => setDireccion(e.target.value)} maxLength={150} className={clasesEntrada} />
        </Campo>
        <Campo etiqueta="Enlace de Google Maps" ayuda="En Google Maps: Compartir → Copiar vínculo">
          <input value={maps} onChange={(e) => setMaps(e.target.value)} inputMode="url" placeholder="https://maps.app.goo.gl/…" className={clasesEntrada} />
        </Campo>
      </Seccion>

      <Seccion titulo="Horario" ayuda="Hora de La Paz.">
        <ul className="flex flex-col gap-2">
          {horario.map((d) => (
            <li key={d.dia} className="grid grid-cols-[6.5rem_auto] items-center gap-2 sm:grid-cols-[7rem_auto_1fr_1fr]">
              <span className="font-semibold">{NOMBRES_DIAS[d.dia - 1]}</span>
              <button
                type="button"
                role="switch"
                aria-checked={d.abierto}
                aria-label={`${NOMBRES_DIAS[d.dia - 1]} abierto`}
                onClick={() => cambiarDia(d.dia, { abierto: !d.abierto })}
                className={cx('flex min-h-12 items-center gap-2 rounded-ds-md px-2 font-semibold', d.abierto ? 'text-exito' : 'text-texto-suave')}
              >
                <span className={cx('relative h-7 w-12 rounded-full transition-colors duration-150', d.abierto ? 'bg-exito' : 'bg-borde-control')}>
                  <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-superficie shadow-ds-sm transition-transform duration-150', d.abierto ? 'translate-x-6' : 'translate-x-1')} />
                </span>
                {d.abierto ? 'Abierto' : 'Cerrado'}
              </button>
              <input type="time" value={d.abre} disabled={!d.abierto} onChange={(e) => cambiarDia(d.dia, { abre: e.target.value })} aria-label={`${NOMBRES_DIAS[d.dia - 1]}: abre`} className={cx(clasesEntrada, 'col-start-1 sm:col-start-auto')} />
              <input type="time" value={d.cierra} disabled={!d.abierto} onChange={(e) => cambiarDia(d.dia, { cierra: e.target.value })} aria-label={`${NOMBRES_DIAS[d.dia - 1]}: cierra`} className={clasesEntrada} />
            </li>
          ))}
        </ul>
      </Seccion>

      <div className="sticky bottom-0 z-10 -mx-1 flex flex-col gap-2 rounded-ds-lg bg-fondo/90 p-1 backdrop-blur">
        {error && <Aviso tipo="error">{error}</Aviso>}
        <Boton tamano="lg" variante={guardado ? 'exito' : 'primario'} onClick={enviar} disabled={guardar.isPending} icono={guardado ? <IconoCheck animado /> : undefined}>
          {guardar.isPending ? 'Guardando…' : guardado ? 'Guardado' : 'Guardar cambios'}
        </Boton>
      </div>
    </div>
  );
}

// ─── Fotos ───

function Fotos({ fotos }: { fotos: FotoNegocioApi[] }) {
  const qc = useQueryClient();
  const tipos = useQuery({ queryKey: ['publico', 'pan'], queryFn: () => pedir<PanesPublicosApi>('/publico/pan', { conSesion: false }) });
  const [subiendo, setSubiendo] = useState<{ categoria: 'PAN' | 'LOCAL'; tipoPanId?: number; reemplaza?: number } | null>(null);
  const [borrando, setBorrando] = useState<FotoNegocioApi | null>(null);
  const local = fotos.filter((f) => f.categoria === 'LOCAL');
  const refrescar = () => {
    void qc.invalidateQueries({ queryKey: CLAVE });
    void qc.invalidateQueries({ queryKey: CLAVE_NEGOCIO });
  };
  const borrar = useMutation({
    mutationFn: (id: number) => pedir<{ ok: true }>(`/negocio/fotos/${id}`, { metodo: 'DELETE' }),
    onSuccess: () => {
      setBorrando(null);
      refrescar();
    },
  });
  const ordenar = useMutation({
    mutationFn: async (lista: FotoNegocioApi[]) => {
      for (const [i, f] of lista.entries()) await pedir(`/negocio/fotos/${f.id}`, { metodo: 'PATCH', cuerpo: { orden: i } });
    },
    onSuccess: refrescar,
  });
  const mover = (i: number, d: -1 | 1) => {
    const n = [...local];
    const j = i + d;
    if (j < 0 || j >= n.length) return;
    [n[i], n[j]] = [n[j]!, n[i]!];
    ordenar.mutate(n);
  };

  return (
    <>
      <Seccion titulo="Fotos del pan" ayuda="Se optimizan en tu navegador antes de subir (1600 px, unos 300 KB). Mejor con fondo liso o transparente.">
        {tipos.isPending && <Skeleton className="h-40 rounded-ds-lg" />}
        <ul className="grid gap-4 sm:grid-cols-2">
          {tipos.data?.tipos.map((t) => {
            const foto = fotos.find((f) => f.categoria === 'PAN' && f.tipoPanId === t.id);
            return (
              <li key={t.id} className="flex flex-col gap-3 rounded-ds-lg border border-borde p-3">
                <p className="font-semibold">{t.nombre}</p>
                <div className="flex aspect-[16/10] items-center justify-center overflow-hidden rounded-ds-md bg-acento-suave">
                  {foto ? (
                    <img src={foto.url} alt={foto.textoAlternativo} className="h-full w-full object-cover" />
                  ) : ilustracionPara(t.nombre) === 'hamburguesa' ? (
                    <SvgPanHamburguesa className="w-1/2" />
                  ) : (
                    <SvgPanNormal className="w-1/2" />
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Boton variante="secundario" onClick={() => setSubiendo({ categoria: 'PAN', tipoPanId: t.id, reemplaza: foto?.id })}>
                    {foto ? 'Cambiar' : 'Subir foto'}
                  </Boton>
                  {foto && (
                    <Boton variante="fantasma" onClick={() => setBorrando(foto)}>
                      Quitar
                    </Boton>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Seccion>

      <Seccion titulo={`Fotos del local (${local.length}/8)`} ayuda="Aparecen en la galería de “Sobre El Trigal”.">
        {borrar.isError && <Aviso tipo="error">{mensajeDeError(borrar.error)}</Aviso>}
        {ordenar.isError && <Aviso tipo="error">{mensajeDeError(ordenar.error)}</Aviso>}
        {local.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {local.map((f, i) => (
              <li key={f.id} className="flex flex-col gap-2 rounded-ds-lg border border-borde p-2">
                <img src={f.url} alt={f.textoAlternativo} className="aspect-[4/3] w-full rounded-ds-md object-cover" />
                <DescripcionFoto foto={f} alGuardar={refrescar} />
                <div className="flex gap-1">
                  <Boton variante="fantasma" className="w-12 px-0" aria-label="Mover antes" disabled={i === 0 || ordenar.isPending} onClick={() => mover(i, -1)}>
                    ↑
                  </Boton>
                  <Boton variante="fantasma" className="w-12 px-0" aria-label="Mover después" disabled={i === local.length - 1 || ordenar.isPending} onClick={() => mover(i, 1)}>
                    ↓
                  </Boton>
                  <Boton variante="fantasma" className="ml-auto" onClick={() => setBorrando(f)}>
                    Quitar
                  </Boton>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div>
          <Boton onClick={() => setSubiendo({ categoria: 'LOCAL' })} disabled={local.length >= 8}>
            + Subir foto
          </Boton>
        </div>
      </Seccion>

      {subiendo && (
        <ModalSubir
          {...subiendo}
          onCerrar={() => setSubiendo(null)}
          onListo={async () => {
            if (subiendo.reemplaza) await pedir(`/negocio/fotos/${subiendo.reemplaza}`, { metodo: 'DELETE' }).catch(() => undefined);
            setSubiendo(null);
            refrescar();
          }}
        />
      )}
      <ModalConfirmar
        abierto={!!borrando}
        onCerrar={() => setBorrando(null)}
        onConfirmar={() => borrando && borrar.mutate(borrando.id)}
        titulo="Quitar foto"
        mensaje={`“${borrando?.textoAlternativo ?? ''}” dejará de verse en la página.`}
        textoConfirmar="Quitar"
        peligro
        ocupado={borrar.isPending}
      />
    </>
  );
}

function DescripcionFoto({ foto, alGuardar }: { foto: FotoNegocioApi; alGuardar: () => void }) {
  const [texto, setTexto] = useState(foto.textoAlternativo);
  const guardar = useMutation({
    mutationFn: () => pedir(`/negocio/fotos/${foto.id}`, { metodo: 'PATCH', cuerpo: { textoAlternativo: texto } }),
    onSuccess: alGuardar,
  });
  return (
    <>
      <input
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={() => texto.trim() !== foto.textoAlternativo && guardar.mutate()}
        maxLength={150}
        aria-label="Descripción de la foto"
        className={cx(clasesEntrada, 'text-base')}
      />
      {guardar.isError && <span className="text-sm text-peligro">{mensajeDeError(guardar.error)}</span>}
    </>
  );
}

function ModalSubir({ categoria, tipoPanId, onCerrar, onListo }: { categoria: 'PAN' | 'LOCAL'; tipoPanId?: number; onCerrar: () => void; onListo: () => Promise<void> }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [imagen, setImagen] = useState<(ImagenOptimizada & { vista: string }) | null>(null);
  const [optimizando, setOptimizando] = useState(false);
  const [alt, setAlt] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => void (imagen && URL.revokeObjectURL(imagen.vista)), [imagen]);

  async function elegir(archivo: File | undefined) {
    if (!archivo) return;
    setError(null);
    setOptimizando(true);
    try {
      const r = await optimizarImagen(archivo);
      setImagen({ ...r, vista: URL.createObjectURL(r.blob) });
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setOptimizando(false);
    }
  }

  const subir = useMutation({
    mutationFn: () => {
      if (!imagen) throw new Error('Elige una foto');
      const q = new URLSearchParams({ categoria, alt: alt.trim(), ...(tipoPanId ? { tipoPanId: String(tipoPanId) } : {}) });
      return enviarBinario<FotoNegocioApi>(`/negocio/fotos?${q.toString()}`, imagen.blob);
    },
    onSuccess: onListo,
    onError: (e) => setError(mensajeDeError(e)),
  });

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={categoria === 'PAN' ? 'Foto del pan' : 'Foto del local'}
      acciones={
        <>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton onClick={() => (alt.trim().length < 3 ? setError('Escribe una descripción de la foto') : subir.mutate())} disabled={!imagen || subir.isPending}>
            {subir.isPending ? 'Subiendo…' : 'Subir'}
          </Boton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error && <Aviso tipo="error">{error}</Aviso>}
        <input ref={entrada} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void elegir(e.target.files?.[0])} />
        {optimizando ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="aspect-[4/3] rounded-ds-md" />
            <p className="text-sm text-texto-suave">Optimizando…</p>
          </div>
        ) : imagen ? (
          <figure className="flex flex-col gap-2">
            <img src={imagen.vista} alt="Vista previa" className="max-h-72 w-full rounded-ds-md object-contain" />
            <figcaption className="text-sm text-texto-suave">
              Optimizada: {Math.round(imagen.blob.size / 1024)} KB · {imagen.ancho}×{imagen.alto} px ·{' '}
              <button type="button" className="underline underline-offset-4" onClick={() => entrada.current?.click()}>
                elegir otra
              </button>
            </figcaption>
          </figure>
        ) : (
          <Boton variante="secundario" tamano="lg" onClick={() => entrada.current?.click()}>
            Elegir foto
          </Boton>
        )}
        <Campo etiqueta="Descripción (obligatoria)" ayuda="Qué se ve en la foto. La leen quienes usan lector de pantalla.">
          <input value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={150} placeholder={categoria === 'PAN' ? 'Ej.: Pan normal recién salido del horno' : 'Ej.: Nuestro mostrador por la mañana'} className={clasesEntrada} />
        </Campo>
      </div>
    </Modal>
  );
}

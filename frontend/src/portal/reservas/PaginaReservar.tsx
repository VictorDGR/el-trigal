import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { estimarReserva, formatearBs, textoDisponible, type OpcionesReservaApi, type ReservaApi, type TipoPanCalculo } from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../../api/cliente';
import { Aviso } from '../../componentes/Aviso';
import { Boton, clasesBoton } from '../../ui/Boton';
import { Campo, clasesEntrada } from '../../ui/Campo';
import { cx } from '../../ui/cx';
import { EstadoVacio } from '../../ui/EstadoVacio';
import { IconoCheck, IconoHamburguesa, IconoPanNormal } from '../../ui/iconos';
import { SelectorSegmentado } from '../../ui/Selector';
import { Skeleton } from '../../ui/Skeleton';
import { ilustracionPara } from '../portada/texto';
import { CLAVE_MIS_RESERVAS } from './ListaReservas';
import { textoEntrega } from './texto';

const ATAJOS = [20, 50, 100];

/** /portal/reservar (SPEC-011 §8): qué pan, cuándo y nota, con la yapa y el estimado en vivo. */
export function PaginaReservar() {
  const qc = useQueryClient();
  const opciones = useQuery({ queryKey: ['portal', 'reservas', 'opciones'], queryFn: () => pedir<OpcionesReservaApi>('/portal/reservas/opciones') });
  const [cantidades, setCantidades] = useState<Record<number, string>>({});
  const [fecha, setFecha] = useState<string | null>(null);
  const [hora, setHora] = useState<string | null>(null);
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviada, setEnviada] = useState<ReservaApi | null>(null);
  useEffect(() => {
    document.title = 'Reservar pan · El Trigal';
  }, []);

  const op = opciones.data;
  const dias = useMemo(() => op?.dias.filter((d) => d.abierto && d.horas.length > 0) ?? [], [op]);
  const dia = dias.find((d) => d.fecha === fecha) ?? dias[0];
  useEffect(() => {
    if (dia && hora && !dia.horas.includes(hora)) setHora(null);
  }, [dia, hora]);

  const lineas = Object.entries(cantidades)
    .map(([id, c]) => ({ tipoPanId: Number(id), cantidad: Number(c) }))
    .filter((l) => Number.isInteger(l.cantidad) && l.cantidad > 0);
  const estimado = useMemo(() => {
    if (!op || lineas.length === 0) return null;
    const mapa = new Map<number, TipoPanCalculo>(op.tipos.map((t) => [t.id, t]));
    try {
      return estimarReserva(lineas, mapa);
    } catch {
      return null;
    }
  }, [op, lineas]);
  const totalPedido = lineas.reduce((s, l) => s + l.cantidad, 0);

  const enviar = useMutation({
    mutationFn: () => pedir<ReservaApi>('/portal/reservas', { metodo: 'POST', cuerpo: { fecha: dia!.fecha, hora, lineas, nota: nota.trim() || undefined } }),
    onSuccess: (r) => {
      setEnviada(r);
      void qc.invalidateQueries({ queryKey: CLAVE_MIS_RESERVAS });
      void qc.invalidateQueries({ queryKey: ['publico', 'pan'] });
      void qc.invalidateQueries({ queryKey: ['portal', 'reservas', 'opciones'] });
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  if (opciones.isPending) return <Skeleton className="h-96 rounded-ds-xl" />;
  if (opciones.isError) return <Aviso tipo="error">{mensajeDeError(opciones.error)}</Aviso>;
  if (!op) return null;
  if (!op.vinculado) {
    return (
      <EstadoVacio
        titulo="Tu cuenta está en revisión"
        texto="Podrás reservar cuando el administrador la apruebe."
        accion={
          <Link to="/portal/cuenta" className={clasesBoton({ variante: 'secundario' })}>
            Ver mi cuenta
          </Link>
        }
      />
    );
  }
  if (!op.activas) return <EstadoVacio titulo="Las reservas están pausadas por hoy" texto="Puedes escribirnos por WhatsApp o pasar por el mostrador." />;

  if (enviada) {
    return (
      <section className="animate-entrar mx-auto flex max-w-md flex-col items-center gap-4 rounded-ds-xl border border-exito/40 bg-superficie p-6 text-center shadow-ds-md">
        <span className="animate-latido flex h-16 w-16 items-center justify-center rounded-full bg-exito-suave text-exito">
          <IconoCheck className="h-9 w-9" animado />
        </span>
        <h1 className="text-2xl font-bold">¡Reserva enviada!</h1>
        <p className="text-lg">La cajera revisará que tu pan esté listo y la confirmará. Te avisamos aquí.</p>
        <p className="text-base text-texto-suave">
          {enviada.lineas.map((l) => `${l.nombre}: ${textoEntrega(l.cantidad, l.panesEntregados)}`).join(' · ')} · retiro a las {enviada.hora}
        </p>
        <div className="flex w-full flex-col gap-2 sm:flex-row">
          <Link to="/portal#reservas" className={clasesBoton({ tamano: 'lg', ancho: 'completo' })}>
            Ver mis reservas
          </Link>
          <Boton
            variante="secundario"
            tamano="lg"
            anchoCompleto
            onClick={() => {
              setEnviada(null);
              setCantidades({});
              setHora(null);
              setNota('');
            }}
          >
            Hacer otra
          </Boton>
        </div>
      </section>
    );
  }

  const esHoy = dia?.etiqueta === 'Hoy';
  const listo = !!estimado && !!dia && !!hora && totalPedido <= op.maxPanes;

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <h1 className="animate-entrar text-3xl font-bold">Reservar pan</h1>

      {/* 1. Qué pan */}
      <div className="animate-entrar flex flex-col gap-3 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm" style={{ animationDelay: '40ms' }}>
        <h2 className="text-xl font-semibold">1. ¿Qué pan?</h2>
        <ul className="flex flex-col gap-3">
          {op.tipos.map((t) => {
            const elegido = cantidades[t.id] !== undefined;
            const linea = estimado?.lineas.find((l) => l.tipoPanId === t.id);
            const Icono = ilustracionPara(t.nombre) === 'hamburguesa' ? IconoHamburguesa : IconoPanNormal;
            return (
              <li key={t.id} className={cx('rounded-ds-lg border-2 p-3 transition-colors duration-150', elegido ? 'border-acento bg-acento-suave/60' : 'border-borde')}>
                <button
                  type="button"
                  aria-pressed={elegido}
                  onClick={() =>
                    setCantidades((c) => {
                      const n = { ...c };
                      if (elegido) delete n[t.id];
                      else n[t.id] = '';
                      return n;
                    })
                  }
                  className="flex min-h-12 w-full items-center gap-3 text-left"
                >
                  <Icono className="h-10 w-10 shrink-0" />
                  <span className="flex-1">
                    <span className="block text-lg font-bold">{t.nombre}</span>
                    <span className="block text-sm text-texto-suave">
                      {formatearBs(t.precioCentavos)} c/u{esHoy ? ` · ${textoDisponible(t.disponibleAprox)} hoy` : ''}
                    </span>
                  </span>
                  <span className={cx('flex h-7 w-7 items-center justify-center rounded-full border-2', elegido ? 'border-primario bg-primario text-sobre-primario' : 'border-borde-control')}>
                    {elegido && <IconoCheck className="h-4 w-4 animate-pop" />}
                  </span>
                </button>
                {elegido && (
                  <div className="animate-aparecer mt-3 flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <Boton variante="secundario" className="w-12 px-0" aria-label="Menos" onClick={() => setCantidades((c) => ({ ...c, [t.id]: String(Math.max(0, (Number(c[t.id]) || 0) - 10)) }))}>
                        −
                      </Boton>
                      <input
                        value={cantidades[t.id]}
                        onChange={(e) => setCantidades((c) => ({ ...c, [t.id]: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                        inputMode="numeric"
                        placeholder="Cantidad"
                        aria-label={`Cantidad de ${t.nombre}`}
                        className={cx(clasesEntrada, 'text-center text-xl font-bold tabular-nums')}
                      />
                      <Boton variante="secundario" className="w-12 px-0" aria-label="Más" onClick={() => setCantidades((c) => ({ ...c, [t.id]: String((Number(c[t.id]) || 0) + 10) }))}>
                        +
                      </Boton>
                    </div>
                    <div className="flex gap-2">
                      {ATAJOS.map((n) => (
                        <button key={n} type="button" onClick={() => setCantidades((c) => ({ ...c, [t.id]: String(n) }))} className="min-h-12 flex-1 rounded-full border border-borde-control px-3 font-semibold hover:bg-superficie-hundida">
                          {n}
                        </button>
                      ))}
                    </div>
                    {linea && (
                      <p className="animate-cifra text-base" aria-live="polite">
                        Recibirás <span className="font-bold">{textoEntrega(linea.cantidad, linea.panesEntregados)}</span> · ≈ {formatearBs(linea.montoEstimadoCentavos)}
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {totalPedido > op.maxPanes && <Aviso tipo="error">Puedes reservar hasta {op.maxPanes} panes por reserva.</Aviso>}
      </div>

      {/* 2. Cuándo */}
      <div className="animate-entrar flex flex-col gap-3 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm" style={{ animationDelay: '80ms' }}>
        <h2 className="text-xl font-semibold">2. ¿Cuándo lo recoges?</h2>
        {dias.length === 0 ? (
          <p className="text-base text-texto-suave">No hay horarios disponibles para reservar. Consulta en el mostrador.</p>
        ) : (
          <>
            {dias.length > 1 && (
              <SelectorSegmentado
                etiqueta="Día de retiro"
                valor={dia?.fecha ?? null}
                onCambiar={(f) => setFecha(f)}
                opciones={dias.map((d) => ({ valor: d.fecha, texto: d.etiqueta }))}
              />
            )}
            {dia && (
              <div role="radiogroup" aria-label={`Hora de retiro (${dia.etiqueta})`} className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {dia.horas.map((h) => (
                  <button
                    key={h}
                    type="button"
                    role="radio"
                    aria-checked={hora === h}
                    onClick={() => setHora(h)}
                    className={cx('min-h-12 rounded-ds-md border-2 font-semibold tabular-nums transition-colors duration-150', hora === h ? 'border-primario bg-primario text-sobre-primario' : 'border-borde hover:bg-superficie-hundida')}
                  >
                    {h}
                  </button>
                ))}
              </div>
            )}
            {dia && !esHoy && <p className="text-sm text-texto-suave">Para {dia.etiqueta.toLowerCase()}, la cajera confirma tu reserva ese mismo día, cuando el pan esté listo.</p>}
          </>
        )}
      </div>

      {/* 3. Nota y resumen */}
      <div className="animate-entrar flex flex-col gap-3 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm" style={{ animationDelay: '120ms' }}>
        <h2 className="text-xl font-semibold">3. Nota (opcional)</h2>
        <Campo etiqueta="¿Algo que debamos saber?">
          <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={120} placeholder="Ej.: Paso con mi hijo" className={clasesEntrada} />
        </Campo>
        {estimado && dia && (
          <div className="rounded-ds-md bg-fondo p-4 text-base" aria-live="polite">
            <p className="text-lg font-bold">
              {estimado.totalPanesEntregados} panes · ≈ {formatearBs(estimado.totalEstimadoCentavos)}
            </p>
            <p className="text-texto-suave">
              {dia.etiqueta}
              {hora ? ` a las ${hora}` : ' · elige la hora'} · el precio final es el del momento de cobrar. No pagas nada ahora.
            </p>
          </div>
        )}
        {error && <Aviso tipo="error">{error}</Aviso>}
        <Boton
          tamano="xl"
          anchoCompleto
          disabled={!listo || enviar.isPending}
          onClick={() => {
            setError(null);
            enviar.mutate();
          }}
        >
          {enviar.isPending ? 'Enviando…' : 'Enviar reserva'}
        </Boton>
        {!listo && <p className="text-center text-sm text-texto-suave">{lineas.length === 0 ? 'Elige el pan y la cantidad.' : !hora ? 'Elige la hora de retiro.' : ''}</p>}
      </div>
    </section>
  );
}

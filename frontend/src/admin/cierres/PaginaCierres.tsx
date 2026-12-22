import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CierreApi, type FilaCierreApi, type ResumenParcialApi } from '@el-trigal/shared';
import { ErrorApi, mensajeDeError, pedir } from '../../api/cliente';
import { Aviso } from '../../componentes/Aviso';
import { Badge } from '../../ui/Badge';
import { Boton } from '../../ui/Boton';
import { EstadoVacio } from '../../ui/EstadoVacio';
import { IconoCalendario } from '../../ui/iconos';
import { ModalConfirmar } from '../../ui/Modal';
import { SkeletonTarjetas } from '../../ui/Skeleton';
import { TEXTO_ANALISIS } from './VistaAnalisis';

export const CLAVE_CIERRES = ['cierres'] as const;
interface EstadoHoy {
  fecha: string;
  cerrado: boolean;
  turnosAbiertos: string[];
  horaCierre: string;
  cierreAutomaticoActivo: boolean;
}
const fechaTexto = (f: string) => f.split('-').reverse().join('/');

/** Admin → Cierres (SPEC-014 §8): el día de hoy con sus botones y la lista de cierres. */
export function PaginaCierres() {
  const qc = useQueryClient();
  const hoy = useQuery({ queryKey: [...CLAVE_CIERRES, 'hoy'], queryFn: () => pedir<EstadoHoy>('/cierres/estado-hoy'), refetchInterval: 30_000 });
  const lista = useQuery({ queryKey: [...CLAVE_CIERRES, 'lista'], queryFn: () => pedir<FilaCierreApi[]>('/cierres'), refetchInterval: 30_000 });
  const [confirmar, setConfirmar] = useState<'cerrar' | 'forzar' | 'parcial' | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'exito' | 'error' | 'aviso'; texto: string } | null>(null);
  const refrescar = () => void qc.invalidateQueries({ queryKey: CLAVE_CIERRES });

  const cerrar = useMutation({
    mutationFn: (forzar: boolean) => pedir<CierreApi>('/admin/cierre-dia', { metodo: 'POST', cuerpo: { fecha: hoy.data!.fecha, forzar } }),
    onSuccess: (c) => {
      setConfirmar(null);
      setAviso({ tipo: 'exito', texto: `Día cerrado (versión ${c.version}). El análisis y el informe llegarán en unos minutos.` });
      refrescar();
    },
    onError: (e) => {
      if (e instanceof ErrorApi && e.status === 409 && e.message.startsWith('Hay turnos abiertos')) {
        setConfirmar('forzar');
        return;
      }
      setConfirmar(null);
      setAviso({ tipo: 'error', texto: mensajeDeError(e) });
    },
  });
  const parcial = useMutation({
    mutationFn: () => pedir<ResumenParcialApi>('/admin/resumen-parcial', { metodo: 'POST' }),
    onSuccess: (r) => {
      setConfirmar(null);
      setAviso({ tipo: 'exito', texto: `Resumen hasta las ${r.hasta} enviado. El análisis llegará en unos minutos.` });
      refrescar();
    },
    onError: (e) => {
      setConfirmar(null);
      setAviso({ tipo: e instanceof ErrorApi && e.status === 429 ? 'aviso' : 'error', texto: mensajeDeError(e) });
    },
  });
  const ahora = new Date();
  const horaActual = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;

  return (
    <section className="flex flex-col gap-4">
      <h1 className="animate-entrar text-3xl font-bold">Cierres del día</h1>

      {/* Hoy */}
      <div className="animate-entrar flex flex-col gap-3 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm" style={{ animationDelay: '40ms' }}>
        {hoy.data ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold">Hoy, {fechaTexto(hoy.data.fecha)}</h2>
              {hoy.data.cerrado ? <Badge tono="exito">Cerrado</Badge> : <Badge tono="aviso">Abierto</Badge>}
            </div>
            {!hoy.data.cerrado && (
              <p className="text-base text-texto-suave">
                {hoy.data.cierreAutomaticoActivo ? `Se cierra solo a las ${hoy.data.horaCierre} si todos los turnos están cerrados.` : 'El cierre automático está apagado (Automatización).'}
              </p>
            )}
            {!hoy.data.cerrado && hoy.data.turnosAbiertos.length > 0 && <Aviso tipo="aviso">Cierre pendiente: turno abierto de {hoy.data.turnosAbiertos.join(', ')}.</Aviso>}
            {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
            {!hoy.data.cerrado && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Boton tamano="lg" onClick={() => setConfirmar('cerrar')} disabled={cerrar.isPending}>
                  Cerrar día ahora
                </Boton>
                <Boton tamano="lg" variante="secundario" onClick={() => setConfirmar('parcial')} disabled={parcial.isPending}>
                  Enviar resumen hasta ahora
                </Boton>
              </div>
            )}
            {hoy.data.cerrado && (
              <Link to={`/admin/cierres/${hoy.data.fecha}`} className="self-start font-semibold text-primario underline-offset-4 hover:underline">
                Ver el cierre de hoy →
              </Link>
            )}
          </>
        ) : (
          <SkeletonTarjetas cantidad={1} />
        )}
      </div>

      {/* Lista */}
      <h2 className="text-xl font-semibold">Días cerrados</h2>
      {lista.isPending && <SkeletonTarjetas cantidad={3} />}
      {lista.isError && <Aviso tipo="error">{mensajeDeError(lista.error)}</Aviso>}
      {lista.data?.length === 0 && <EstadoVacio icono={<IconoCalendario className="h-10 w-10" />} titulo="Todavía no hay días cerrados" texto="Al cerrar el día aparece aquí con su análisis." />}
      <ul className="flex flex-col gap-2">
        {lista.data?.map((c) => (
          <li key={c.fecha}>
            <Link to={`/admin/cierres/${c.fecha}`} className="ds-mueve flex min-h-14 flex-wrap items-center gap-3 rounded-ds-lg border border-borde bg-superficie px-4 py-3 shadow-ds-sm transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-ds-md">
              <span className="w-28 text-lg font-bold tabular-nums">{fechaTexto(c.fecha)}</span>
              <span className="flex-1 text-lg font-semibold tabular-nums">{c.totalBs}</span>
              <span className="flex flex-wrap gap-2">
                {c.version > 1 && <Badge tono="neutro">Versión {c.version}</Badge>}
                {c.forzado && <Badge tono="aviso">Forzado</Badge>}
                {c.estado === 'REABIERTO' && <Badge tono="aviso">Reabierto</Badge>}
                {c.estadoAnalisis && <Badge tono={TEXTO_ANALISIS[c.estadoAnalisis].tono}>{TEXTO_ANALISIS[c.estadoAnalisis].texto}</Badge>}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <ModalConfirmar
        abierto={confirmar === 'cerrar'}
        onCerrar={() => setConfirmar(null)}
        onConfirmar={() => cerrar.mutate(false)}
        titulo="Cerrar el día"
        mensaje="Se calculan las cifras del día, quedan guardadas y se envían para el análisis y el informe. Después no se podrá vender ni registrar carros con esta fecha (salvo que lo reabras)."
        textoConfirmar="Cerrar día"
        ocupado={cerrar.isPending}
      />
      <ModalConfirmar
        abierto={confirmar === 'forzar'}
        onCerrar={() => setConfirmar(null)}
        onConfirmar={() => cerrar.mutate(true)}
        titulo="Hay turnos abiertos"
        mensaje={`Turno abierto de ${hoy.data?.turnosAbiertos.join(', ') || 'un cajero'}. ¿Cerrar igual? Quedará marcado "Cierre con turnos abiertos" y la cajera podrá cerrar su turno después.`}
        textoConfirmar="Cerrar igual"
        peligro
        ocupado={cerrar.isPending}
      />
      <ModalConfirmar
        abierto={confirmar === 'parcial'}
        onCerrar={() => setConfirmar(null)}
        onConfirmar={() => parcial.mutate()}
        titulo="Resumen hasta ahora"
        mensaje={`Se enviará el análisis con los datos de hoy hasta las ${horaActual}. No cierra el día ni los turnos.`}
        textoConfirmar="Enviar resumen"
        ocupado={parcial.isPending}
      />
    </section>
  );
}


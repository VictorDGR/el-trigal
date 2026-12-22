import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ConfiguracionAutomatizacionSchema,
  CREDITOS_PLAN_GRATIS,
  formatearBs,
  formatearFechaHora,
  parsearBs,
  type ConfiguracionAutomatizacion,
  type EnvioApi,
  type EstadoEnvio,
  type ListaEnviosApi,
  type ResultadoPruebaApi,
  type TipoEnvio,
} from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { Badge } from '../ui/Badge';
import { Boton } from '../ui/Boton';
import { Campo, clasesEntrada } from '../ui/Campo';
import { cx } from '../ui/cx';
import { EstadoVacio } from '../ui/EstadoVacio';
import { IconoCheck } from '../ui/iconos';
import { Modal } from '../ui/Modal';
import { SelectorSegmentado } from '../ui/Selector';
import { Skeleton, SkeletonTarjetas } from '../ui/Skeleton';

export const CLAVE_ENVIOS = ['admin', 'envios'] as const;
const LIMITE_GRATIS = CREDITOS_PLAN_GRATIS;

const NOMBRE_TIPO: Record<TipoEnvio, string> = {
  TURNO_CERRADO: 'Turno cerrado',
  DESCUADRE: 'Descuadre',
  AUDITORIA: 'Auditoría',
  CIERRE_DIA: 'Cierre del día',
  RESUMEN_PARCIAL: 'Resumen parcial',
  PRUEBA: 'Prueba',
};
const TONO_ESTADO: Record<EstadoEnvio, 'aviso' | 'exito' | 'peligro'> = { PENDIENTE: 'aviso', ENVIADO: 'exito', FALLIDO: 'peligro' };
const TEXTO_ESTADO: Record<EstadoEnvio, string> = { PENDIENTE: 'Pendiente', ENVIADO: 'Enviado', FALLIDO: 'Fallido' };

/** Admin → Automatización (SPEC-013 §6): envíos a Make.com, prueba de conexión y configuración. */
export function PaginaAutomatizacion() {
  const [pestana, setPestana] = useState<'envios' | 'config'>('envios');
  return (
    <section className="flex flex-col gap-4">
      <h1 className="animate-entrar text-3xl font-bold">Automatización</h1>
      <SelectorSegmentado
        etiqueta="Sección"
        valor={pestana}
        onCambiar={setPestana}
        opciones={[
          { valor: 'envios', texto: 'Envíos a Make' },
          { valor: 'config', texto: 'Configuración' },
        ]}
      />
      <div key={pestana} className="animate-aparecer">
        {pestana === 'envios' ? <Envios /> : <Configuracion />}
      </div>
    </section>
  );
}

function Envios() {
  const qc = useQueryClient();
  const [estado, setEstado] = useState<EstadoEnvio | 'TODOS'>('TODOS');
  const [tipo, setTipo] = useState<TipoEnvio | ''>('');
  const [viendo, setViendo] = useState<EnvioApi | null>(null);
  const [prueba, setPrueba] = useState<ResultadoPruebaApi | null>(null);
  const filtro = new URLSearchParams({ ...(estado !== 'TODOS' ? { estado } : {}), ...(tipo ? { tipo } : {}) }).toString();
  const lista = useQuery({ queryKey: [...CLAVE_ENVIOS, filtro], queryFn: () => pedir<ListaEnviosApi>(`/admin/envios${filtro ? `?${filtro}` : ''}`), refetchInterval: 30_000 });
  const refrescar = () => void qc.invalidateQueries({ queryKey: CLAVE_ENVIOS });
  const reintentar = useMutation({ mutationFn: (id: number) => pedir<EnvioApi>(`/admin/envios/${id}/reintentar`, { metodo: 'POST' }), onSuccess: refrescar });
  const probar = useMutation({
    mutationFn: () => pedir<ResultadoPruebaApi>('/admin/envios/prueba', { metodo: 'POST' }),
    onSuccess: (r) => {
      setPrueba(r);
      refrescar();
    },
  });
  const datos = lista.data;

  return (
    <div className="flex flex-col gap-4">
      {datos && !datos.configurado && (
        <Aviso tipo="aviso">
          Automatización sin configurar: falta <code>MAKE_WEBHOOK_URL</code> en <code>backend/.env</code>. Los eventos se guardan igual y se enviarán cuando esté configurada.
        </Aviso>
      )}
      {datos?.alertaCreditos && (
        <Aviso tipo="aviso">
          Ya usaste cerca del 80 % de los créditos gratis de Make este mes (≈ {datos.creditosEstimadosMes} de {LIMITE_GRATIS}). Si se acaban, Make deja de procesar hasta el mes siguiente: usa menos resúmenes parciales o revisa el plan en make.com.
        </Aviso>
      )}
      {datos && datos.fallidos > 0 && <Aviso tipo="error">Hay {datos.fallidos} {datos.fallidos === 1 ? 'envío fallido' : 'envíos fallidos'}. Revisa Make y usa "Reintentar ahora".</Aviso>}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-ds-lg border border-borde bg-superficie p-4 shadow-ds-sm">
          <p className="text-sm text-texto-suave">Créditos de Make este mes (estimado)</p>
          {datos ? (
            <>
              <p className="text-2xl font-bold tabular-nums">
                ≈ {datos.creditosEstimadosMes} <span className="text-base font-semibold text-texto-suave">de {LIMITE_GRATIS}</span>
              </p>
              <div className="h-3 w-full overflow-hidden rounded-full bg-superficie-hundida" role="progressbar" aria-valuemin={0} aria-valuemax={LIMITE_GRATIS} aria-valuenow={datos.creditosEstimadosMes} aria-label="Créditos de Make usados este mes">
                <div className={cx('h-full rounded-full transition-[width] duration-300', datos.alertaCreditos ? 'bg-aviso' : 'bg-exito')} style={{ width: `${Math.min(100, (datos.creditosEstimadosMes * 100) / LIMITE_GRATIS)}%` }} />
              </div>
              <p className="text-sm text-texto-suave">{datos.enviadosEsteMes} envíos. Estimación según el tipo de cada envío; el número exacto está en Make.</p>
            </>
          ) : (
            <Skeleton className="h-8 w-20" />
          )}
        </div>
        <div className="flex flex-col gap-2 rounded-ds-lg border border-borde bg-superficie p-4 shadow-ds-sm">
          <p className="text-sm text-texto-suave">Conexión con Make</p>
          <Boton variante="secundario" onClick={() => probar.mutate()} disabled={probar.isPending}>
            {probar.isPending ? 'Probando…' : 'Probar conexión'}
          </Boton>
          {prueba && <Aviso tipo={prueba.ok ? 'exito' : 'error'}>{prueba.mensaje}</Aviso>}
          {probar.isError && <Aviso tipo="error">{mensajeDeError(probar.error)}</Aviso>}
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <SelectorSegmentado
            etiqueta="Estado"
            valor={estado}
            onCambiar={setEstado}
            opciones={[
              { valor: 'TODOS', texto: 'Todos' },
              { valor: 'PENDIENTE', texto: 'Pendientes' },
              { valor: 'ENVIADO', texto: 'Enviados' },
              { valor: 'FALLIDO', texto: datos && datos.fallidos > 0 ? `Fallidos (${datos.fallidos})` : 'Fallidos' },
            ]}
          />
        </div>
        <div className="sm:w-56">
          <Campo etiqueta="Tipo">
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoEnvio | '')} className={clasesEntrada}>
              <option value="">Todos</option>
              {(Object.keys(NOMBRE_TIPO) as TipoEnvio[]).map((t) => (
                <option key={t} value={t}>
                  {NOMBRE_TIPO[t]}
                </option>
              ))}
            </select>
          </Campo>
        </div>
      </div>

      {lista.isPending && <SkeletonTarjetas cantidad={3} />}
      {lista.isError && <Aviso tipo="error">{mensajeDeError(lista.error)}</Aviso>}
      {reintentar.isError && <Aviso tipo="error">{mensajeDeError(reintentar.error)}</Aviso>}
      {datos?.envios.length === 0 && <EstadoVacio titulo="Sin envíos" texto="Al cerrar un turno o cambiar un precio aparecerán aquí." />}
      <ul className="flex flex-col gap-2">
        {datos?.envios.map((e) => (
          <li key={e.id} className={cx('flex flex-wrap items-start gap-3 rounded-ds-lg border bg-superficie p-4 shadow-ds-sm', e.estado === 'FALLIDO' ? 'border-peligro/40' : 'border-borde')}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {NOMBRE_TIPO[e.tipo]}
                {e.subtipo && <span className="text-texto-suave"> · {e.subtipo.replace(/_/g, ' ').toLowerCase()}</span>}
              </p>
              <p className="text-sm text-texto-suave">
                {formatearFechaHora(e.creadoEn)} · {e.claveIdempotencia} · {e.intentos} {e.intentos === 1 ? 'intento' : 'intentos'}
              </p>
              {e.estado === 'PENDIENTE' && e.intentos > 0 && <p className="text-sm text-texto-suave">Próximo intento: {formatearFechaHora(e.siguienteIntento)}</p>}
              {e.ultimoError && e.estado !== 'ENVIADO' && <p className="text-sm text-peligro">Último error: {e.ultimoError}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tono={TONO_ESTADO[e.estado]}>{TEXTO_ESTADO[e.estado]}</Badge>
              <Boton variante="fantasma" onClick={() => setViendo(e)}>
                Ver datos
              </Boton>
              {e.estado !== 'ENVIADO' && (
                <Boton variante="secundario" onClick={() => reintentar.mutate(e.id)} disabled={reintentar.isPending}>
                  Reintentar ahora
                </Boton>
              )}
            </div>
          </li>
        ))}
      </ul>

      <Modal abierto={!!viendo} onCerrar={() => setViendo(null)} titulo="Datos enviados" ancho="lg">
        {viendo && <pre className="max-h-[60dvh] overflow-auto rounded-ds-md bg-superficie-hundida p-3 text-sm">{JSON.stringify(viendo.payload, null, 2)}</pre>}
      </Modal>
    </div>
  );
}

function Configuracion() {
  const qc = useQueryClient();
  const cfg = useQuery({ queryKey: ['admin', 'automatizacion'], queryFn: () => pedir<ConfiguracionAutomatizacion>('/admin/automatizacion') });
  const [umbral, setUmbral] = useState('');
  const [horaCierre, setHoraCierre] = useState('20:00');
  const [forzado, setForzado] = useState('23:30');
  const [activo, setActivo] = useState(true);
  const [minutos, setMinutos] = useState('15');
  const [maxParciales, setMaxParciales] = useState('2');
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const cargado = useRef(false);
  const espera = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(espera.current), []);
  useEffect(() => {
    if (!cfg.data || cargado.current) return;
    cargado.current = true;
    setUmbral(formatearBs(cfg.data.umbralDescuadreCentavos).replace('Bs ', ''));
    setHoraCierre(cfg.data.horaCierre);
    setForzado(cfg.data.horaCierreForzado);
    setActivo(cfg.data.cierreAutomaticoActivo);
    setMinutos(String(cfg.data.minutosEntreResumenes));
    setMaxParciales(String(cfg.data.maxResumenesParcialesPorDia));
  }, [cfg.data]);

  const guardar = useMutation({
    mutationFn: (d: ConfiguracionAutomatizacion) => pedir<ConfiguracionAutomatizacion>('/admin/automatizacion', { metodo: 'PATCH', cuerpo: d }),
    onSuccess: (r) => {
      qc.setQueryData(['admin', 'automatizacion'], r);
      setGuardado(true);
      window.clearTimeout(espera.current);
      espera.current = window.setTimeout(() => setGuardado(false), 1200);
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  if (cfg.isPending) return <Skeleton className="h-72 rounded-ds-xl" />;
  if (cfg.isError) return <Aviso tipo="error">{mensajeDeError(cfg.error)}</Aviso>;

  function enviar() {
    setError(null);
    const r = ConfiguracionAutomatizacionSchema.safeParse({
      umbralDescuadreCentavos: parsearBs(umbral) ?? 0,
      horaCierre,
      cierreAutomaticoActivo: activo,
      horaCierreForzado: forzado,
      minutosEntreResumenes: Number(minutos),
      maxResumenesParcialesPorDia: Number(maxParciales),
    });
    if (!r.success) {
      setError(r.error.issues[0]?.message ?? 'Revisa los datos');
      return;
    }
    guardar.mutate(r.data);
  }

  return (
    <div className="flex flex-col gap-4 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm">
      <Campo etiqueta="Umbral de descuadre (Bs)" ayuda="Si un cierre de caja tiene una diferencia igual o mayor, se avisa al dueño por correo.">
        <input value={umbral} onChange={(e) => setUmbral(e.target.value)} inputMode="decimal" className={clasesEntrada} />
      </Campo>
      <p className="text-sm text-texto-suave">Cierre automático del día y resúmenes parciales (los botones están en Admin → Cierres):</p>
      <button type="button" role="switch" aria-checked={activo} onClick={() => setActivo((x) => !x)} className="flex min-h-12 items-center gap-3 self-start font-semibold">
        <span className={cx('relative h-7 w-12 rounded-full transition-colors duration-150', activo ? 'bg-exito' : 'bg-borde-control')}>
          <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-superficie shadow-ds-sm transition-transform duration-150', activo ? 'translate-x-6' : 'translate-x-1')} />
        </span>
        Cierre automático {activo ? 'activo' : 'apagado'}
      </button>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Hora de cierre">
          <input type="time" value={horaCierre} onChange={(e) => setHoraCierre(e.target.value)} className={clasesEntrada} />
        </Campo>
        <Campo etiqueta="Cierre forzado" ayuda="Si aún hay turnos abiertos.">
          <input type="time" value={forzado} onChange={(e) => setForzado(e.target.value)} className={clasesEntrada} />
        </Campo>
        <Campo etiqueta="Minutos entre resúmenes parciales">
          <input value={minutos} onChange={(e) => setMinutos(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" className={clasesEntrada} />
        </Campo>
        <Campo etiqueta="Máximo de resúmenes parciales por día" ayuda="Cada uno gasta unos 11 créditos de Make.">
          <input value={maxParciales} onChange={(e) => setMaxParciales(e.target.value.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" className={clasesEntrada} />
        </Campo>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <Boton tamano="lg" variante={guardado ? 'exito' : 'primario'} onClick={enviar} disabled={guardar.isPending} icono={guardado ? <IconoCheck animado /> : undefined}>
        {guardar.isPending ? 'Guardando…' : guardado ? 'Guardado' : 'Guardar configuración'}
      </Boton>
    </div>
  );
}

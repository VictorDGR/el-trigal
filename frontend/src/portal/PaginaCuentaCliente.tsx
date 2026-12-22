import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EstadoVinculo, MiPerfilApi, SolicitarVinculoEntrada } from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { useSesion } from '../sesion/SesionProvider';
import { Badge } from '../ui/Badge';
import { Boton } from '../ui/Boton';
import { Campo, clasesEntrada } from '../ui/Campo';
import { IconoCheck } from '../ui/iconos';
import { Modal } from '../ui/Modal';
import { Skeleton } from '../ui/Skeleton';
import { FormPerfil } from './FormPerfil';
import { ListaReservas } from './reservas/ListaReservas';
import { SelectorSegmentado } from '../ui/Selector';
import { clasesBoton } from '../ui/Boton';
import { CLAVE_MI_PERFIL } from './PaginaBienvenida';

const ESTADOS: Record<EstadoVinculo, { tono: 'aviso' | 'exito' | 'peligro' | 'neutro'; texto: string; icono: ReactNode }> = {
  PENDIENTE: { tono: 'aviso', texto: 'Vínculo pendiente', icono: '…' },
  VINCULADO: { tono: 'exito', texto: 'Cuenta vinculada', icono: <IconoCheck className="h-4 w-4" /> },
  RECHAZADA: { tono: 'peligro', texto: 'Vínculo rechazado', icono: '!' },
  SIN_CLIENTE: { tono: 'neutro', texto: 'Sin ficha de cliente', icono: 'i' },
};

/**
 * /portal/cuenta (SPEC-010 §6.1): saludo, estado del vínculo con su acción, y editar perfil.
 * (Antes era el inicio provisional del portal, SPEC-009.)
 */
export function PaginaCuentaCliente() {
  const qc = useQueryClient();
  const { refrescar } = useSesion();
  const perfil = useQuery({ queryKey: CLAVE_MI_PERFIL, queryFn: () => pedir<MiPerfilApi>('/portal/perfil') });
  const [editando, setEditando] = useState(false);
  const [pidiendo, setPidiendo] = useState(false);
  const [nota, setNota] = useState('');
  const [vista, setVista] = useState<'activas' | 'historial'>('activas');
  useEffect(() => {
    document.title = 'Mi cuenta · El Trigal';
  }, []);

  const vincular = useMutation({
    mutationFn: (datos: SolicitarVinculoEntrada) => pedir<MiPerfilApi['vinculo']>('/portal/vinculo', { metodo: 'POST', cuerpo: datos }),
    onSuccess: () => {
      setPidiendo(false);
      setNota('');
      void qc.invalidateQueries({ queryKey: CLAVE_MI_PERFIL });
    },
  });

  if (perfil.isPending) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-2/3 rounded-ds-md" />
        <Skeleton className="h-40 rounded-ds-xl" />
      </div>
    );
  }
  if (perfil.isError) return <Aviso tipo="error">{mensajeDeError(perfil.error)}</Aviso>;

  const { perfil: datos, vinculo, correo } = perfil.data;
  const estado = ESTADOS[vinculo.estado];
  const puedeElegir = vinculo.estado === 'RECHAZADA' || vinculo.estado === 'SIN_CLIENTE';

  return (
    <section className="flex flex-col gap-4">
      <h1 className="animate-entrar text-3xl font-bold break-words">Hola, {datos?.nombre ?? perfil.data.nombreGoogle}</h1>

      <div className="animate-entrar flex flex-col gap-3 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm" style={{ animationDelay: '40ms' }}>
        <div>
          <Badge tono={estado.tono} icono={estado.icono}>
            {estado.texto}
          </Badge>
        </div>
        {vinculo.estado === 'PENDIENTE' && <p className="text-base">El administrador revisará tu solicitud para unir tu cuenta con tu ficha de cliente. Te avisamos aquí.</p>}
        {vinculo.estado === 'VINCULADO' && <p className="text-base">Tu cuenta está unida a tu ficha de cliente de El Trigal.</p>}
        {vinculo.estado === 'RECHAZADA' && (
          <Aviso tipo="error">
            <span className="font-semibold">Comentario del administrador:</span> {vinculo.comentarioAdmin}
          </Aviso>
        )}
        {vincular.isError && <Aviso tipo="error">{mensajeDeError(vincular.error)}</Aviso>}
        {puedeElegir && (
          <div className="flex flex-col gap-3 sm:flex-row">
            <Boton tamano="lg" onClick={() => vincular.mutate({ yaCompro: false })} disabled={vincular.isPending}>
              Soy cliente nuevo
            </Boton>
            <Boton tamano="lg" variante="secundario" onClick={() => setPidiendo(true)} disabled={vincular.isPending}>
              Ya compro en El Trigal
            </Boton>
          </div>
        )}
      </div>

      <div className="animate-entrar flex flex-col gap-3 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm" style={{ animationDelay: '80ms' }}>
        <h2 className="text-xl font-semibold">Mi perfil</h2>
        {datos && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-base">
            <dt className="text-texto-suave">Celular</dt>
            <dd className="tabular-nums">{datos.celular}</dd>
            <dt className="text-texto-suave">Tienda</dt>
            <dd className="break-words">{datos.nombreTienda}</dd>
            <dt className="text-texto-suave">Correo</dt>
            <dd className="break-all">{correo ?? '—'}</dd>
          </dl>
        )}
        <div>
          <Boton variante="secundario" onClick={() => setEditando(true)}>
            Editar perfil
          </Boton>
        </div>
      </div>

      {vinculo.estado === 'VINCULADO' && (
        <div className="animate-entrar flex flex-col gap-3 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm" style={{ animationDelay: '100ms' }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">Mis reservas</h2>
            <Link to="/portal/reservar" className={clasesBoton({})}>
              Nueva reserva
            </Link>
          </div>
          <SelectorSegmentado
            etiqueta="Reservas"
            valor={vista}
            onCambiar={setVista}
            opciones={[
              { valor: 'activas', texto: 'Próximas' },
              { valor: 'historial', texto: 'Historial' },
            ]}
          />
          <ListaReservas key={vista} filtro={vista} vacio={<p className="text-base text-texto-suave">{vista === 'activas' ? 'No tienes reservas próximas.' : 'Aún no hay reservas en tu historial.'}</p>} />
        </div>
      )}

      <p className="animate-entrar text-center text-base" style={{ animationDelay: '120ms' }}>
        <Link to="/portal" className="inline-flex min-h-12 items-center rounded-ds-md px-3 font-semibold text-primario underline-offset-4 hover:underline">
          ← Volver a la portada
        </Link>
      </p>

      <Modal abierto={editando} onCerrar={() => setEditando(false)} titulo="Editar perfil">
        {datos && (
          <FormPerfil
            inicial={datos}
            conVinculo={false}
            textoBoton="Guardar"
            onCancelar={() => setEditando(false)}
            onListo={async () => {
              setEditando(false);
              await Promise.all([qc.invalidateQueries({ queryKey: CLAVE_MI_PERFIL }), refrescar()]);
            }}
          />
        )}
      </Modal>

      <Modal
        abierto={pidiendo}
        onCerrar={() => setPidiendo(false)}
        titulo="Unir con mi ficha de cliente"
        acciones={
          <>
            <Boton variante="secundario" onClick={() => setPidiendo(false)}>
              Cancelar
            </Boton>
            <Boton onClick={() => vincular.mutate({ yaCompro: true, nota: nota.trim() || undefined })} disabled={vincular.isPending}>
              {vincular.isPending ? 'Enviando…' : 'Enviar solicitud'}
            </Boton>
          </>
        }
      >
        <Campo etiqueta="¿Cómo te conocen en la panadería? (opcional)" ayuda="Así el administrador te encuentra más rápido.">
          <textarea value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} rows={3} placeholder="Ej.: Doña Rosa, tienda en la calle Bolívar" className={`${clasesEntrada} py-3`} />
        </Campo>
      </Modal>
    </section>
  );
}

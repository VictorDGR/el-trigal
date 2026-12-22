import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { LoginAdminSchema, LoginPinSchema, type CajeroLogin, type RespuestaLogin } from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { BotonGoogle, useGoogleDisponible } from '../componentes/BotonGoogle';
import { inicioDe, useSesion } from '../sesion/SesionProvider';
import { esDispositivoPersonal, olvidarDispositivoPersonal } from '../sesion/almacen';
import { usarMedia } from '../portal/portada/usarMedia';
import { googleSoloDesdePc } from './google';
import { BarraNoche, BotonOro, EnlaceCandado, LogoTrigal, MensajeNoche, PanelVidrio, SelectorIngreso, VistaClientes, VistaClientesPc, type TipoIngreso } from './noche';
import { TecladoPin } from './TecladoPin';

/**
 * /login — SPEC-008 Etapa C: tema noche con dorado.
 * PC (≥ 768 px): barra superior y dos paneles de vidrio (Administración | Cajera / Mostrador).
 * Celular: selector "Clientes | Personal". La autenticación no cambia (SPEC-002 y SPEC-009).
 */
export function PaginaLogin() {
  const { usuario, aviso } = useSesion();
  const googleDisponible = useGoogleDisponible();
  const esPc = usarMedia('(min-width: 768px)');

  if (usuario) return <Navigate to={inicioDe(usuario.rol)} replace />;

  return <main className="fondo-noche min-h-dvh overflow-x-hidden">{esPc ? <LoginPc aviso={aviso} google={googleDisponible} /> : <LoginCelular aviso={aviso} google={googleDisponible} />}</main>;
}

interface PropsVista {
  aviso: string | null;
  google: boolean | undefined;
}

function LoginPc({ aviso, google }: PropsVista) {
  // Lo principal es la entrada del cliente; el personal va en la segunda pestaña.
  const [pestana, setPestana] = useState<TipoIngreso>('clientes');
  return (
    <div className="flex min-h-dvh flex-col">
      <BarraNoche />
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-6 py-8">
        <SelectorIngreso valor={pestana} onCambiar={setPestana} />
        {aviso && <MensajeNoche tipo="info">{aviso}</MensajeNoche>}
        {pestana === 'clientes' ? (
          <VistaClientesPc disponible={google} pie={<EnlaceCandado onClick={() => setPestana('personal')}>Personal / Acceso con PIN</EnlaceCandado>} />
        ) : (
        <>
        <div className="grid grid-cols-2 items-stretch gap-6">
          <PanelVidrio className="flex flex-col">
            <PanelAdmin conGoogle={google === true} />
          </PanelVidrio>
          <PanelVidrio retrasoMs={90} className="flex flex-col">
            <PanelCajera />
          </PanelVidrio>
        </div>
        <div className="animate-entrar flex flex-col items-center gap-1" style={{ animationDelay: '200ms' }}>
          <button type="button" onClick={() => setPestana('clientes')} className="inline-flex min-h-12 items-center rounded-ds-md px-3 text-base font-semibold text-oro underline-offset-4 hover:underline">
            ¿Eres cliente? Entra aquí
          </button>
          <DispositivoDeCliente />
        </div>
        </>
        )}
      </div>
    </div>
  );
}

function LoginCelular({ aviso, google }: PropsVista) {
  // Pedido del responsable: siempre se abre primero la entrada del cliente.
  const [pestana, setPestana] = useState<TipoIngreso>('clientes');
  const [verAdmin, setVerAdmin] = useState(false);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 pt-6 pb-8">
      <SelectorIngreso valor={pestana} onCambiar={setPestana} />

      {aviso && <MensajeNoche tipo="info">{aviso}</MensajeNoche>}

      {pestana === 'clientes' ? (
        <VistaClientes disponible={google} pie={<EnlaceCandado onClick={() => setPestana('personal')}>Personal / Acceso con PIN</EnlaceCandado>} />
      ) : (
        <div key="personal" className="flex flex-col gap-5">
          <div className="animate-panel">
            <LogoTrigal />
          </div>
          <PanelVidrio retrasoMs={60}>
            <PanelCajera />
          </PanelVidrio>
          {verAdmin ? (
            <PanelVidrio>
              <PanelAdmin conGoogle={google === true} />
            </PanelVidrio>
          ) : (
            <button type="button" onClick={() => setVerAdmin(true)} className="mx-auto inline-flex min-h-12 items-center rounded-ds-md px-3 text-base font-semibold text-oro underline-offset-4 hover:underline">
              ¿Eres administrador?
            </button>
          )}
          <DispositivoDeCliente />
        </div>
      )}
    </div>
  );
}

/** SPEC-010 §6.5: quita la marca de "dispositivo del personal" (vuelve a abrir la portada en "/"). */
function DispositivoDeCliente() {
  const navegar = useNavigate();
  const [marcado, setMarcado] = useState(esDispositivoPersonal);
  if (!marcado) return null;
  return (
    <p className="text-center text-sm">
      <button
        type="button"
        onClick={() => {
          olvidarDispositivoPersonal();
          setMarcado(false);
          navegar('/');
        }}
        className="inline-flex min-h-12 items-center rounded-ds-md px-3 text-noche-texto-suave underline underline-offset-4 hover:text-noche-texto"
      >
        Este dispositivo es de un cliente
      </button>
    </p>
  );
}

function Cabecera({ titulo, subtitulo, etiqueta }: { titulo: string; subtitulo: string; etiqueta?: string }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-2xl font-extrabold tracking-wide text-noche-texto uppercase sm:text-[1.7rem]">{titulo}</h2>
        <p className="mt-1 text-base text-noche-texto-suave">{subtitulo}</p>
      </div>
      {etiqueta && <span className="rounded-ds-md border border-oro/50 bg-oro/10 px-2.5 py-1 text-sm font-semibold text-oro">{etiqueta}</span>}
    </div>
  );
}

function PanelCajera() {
  const { entrar, limpiarAviso } = useSesion();
  const [cajero, setCajero] = useState<CajeroLogin | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errores, setErrores] = useState(0);

  const cajeros = useQuery({
    queryKey: ['cajeros-login'],
    queryFn: () => pedir<CajeroLogin[]>('/auth/cajeros', { conSesion: false }),
  });

  const login = useMutation({
    mutationFn: (datos: { cajeroId: number; pin: string }) => pedir<RespuestaLogin>('/auth/pin', { metodo: 'POST', cuerpo: datos, conSesion: false }),
    onSuccess: entrar,
    onError: (e) => {
      setError(mensajeDeError(e)); // incluye el bloqueo tras 5 intentos
      setErrores((n) => n + 1);
      setPin(''); // tras un error se limpian las casillas
    },
  });

  function intentarEntrar() {
    if (!cajero) return;
    const datos = LoginPinSchema.safeParse({ cajeroId: cajero.id, pin });
    if (!datos.success) {
      setError(datos.error.issues[0]?.message ?? 'PIN inválido');
      setErrores((n) => n + 1);
      return;
    }
    login.mutate(datos.data);
  }

  function elegir(c: CajeroLogin | null) {
    limpiarAviso();
    setError(null);
    setErrores(0);
    setPin('');
    setCajero(c);
  }

  return (
    <div className="flex flex-1 flex-col gap-5">
      <Cabecera titulo="Cajera / Mostrador" subtitulo="Registro de ventas, carros y control de turno" />

      {!cajero ? (
        <div className="flex flex-col gap-3">
          <h3 className="text-lg font-semibold text-noche-texto">¿Quién eres?</h3>
          {cajeros.isPending && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <span className="h-20 animate-pulse rounded-ds-lg bg-noche-elevada/70" />
              <span className="h-20 animate-pulse rounded-ds-lg bg-noche-elevada/70" />
            </div>
          )}
          {cajeros.isError && <MensajeNoche tipo="error">{mensajeDeError(cajeros.error)}</MensajeNoche>}
          {cajeros.data?.length === 0 && <MensajeNoche tipo="info">No hay cajeros activos. Pide al administrador que cree uno.</MensajeNoche>}
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {cajeros.data?.map((c, i) => (
              <li key={c.id} className="animate-aparecer" style={{ animationDelay: `${i * 40}ms` }}>
                <button
                  type="button"
                  onClick={() => elegir(c)}
                  className="ds-mueve flex min-h-20 w-full items-center gap-3 rounded-ds-lg border border-noche-control/60 bg-noche-elevada/70 px-4 text-left text-xl font-semibold break-words text-noche-texto transition-[transform,border-color,background-color] duration-150 ease-presion hover:-translate-y-0.5 hover:border-oro/80 active:scale-[0.98] active:duration-0"
                >
                  <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-linear-to-b from-oro to-oro-intenso text-xl font-bold text-sobre-oro">
                    {c.nombre.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0">{c.nombre}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="animate-aparecer flex flex-col items-center gap-4">
          <div className="flex w-full items-center gap-3">
            <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-linear-to-b from-oro to-oro-intenso text-lg font-bold text-sobre-oro">
              {cajero.nombre.trim().charAt(0).toUpperCase()}
            </span>
            <p className="min-w-0 flex-1 text-xl font-bold break-words text-noche-texto">{cajero.nombre}</p>
            <button type="button" onClick={() => elegir(null)} className="inline-flex min-h-12 items-center rounded-ds-md px-2 text-base font-semibold text-oro underline-offset-4 hover:underline">
              Cambiar de cajero
            </button>
          </div>
          {error && <MensajeNoche tipo="error">{error}</MensajeNoche>}
          <TecladoPin
            pin={pin}
            onCambiar={(p) => {
              setPin(p);
              setError(null);
            }}
            onEntrar={intentarEntrar}
            ocupado={login.isPending}
            errores={errores}
          />
        </div>
      )}

      {/* SPEC-015 implementada: la caja sigue cobrando sin conexión una vez dentro */}
      <p className="mt-auto pt-2 text-center text-sm text-noche-texto-suave">Modo sin conexión disponible</p>
    </div>
  );
}

const ENTRADA_NOCHE =
  'min-h-12 w-full rounded-ds-md border-2 border-noche-control/70 bg-noche-elevada/80 px-4 text-lg text-noche-texto outline-none transition-colors placeholder:text-noche-texto-suave/70 focus:border-oro';

function PanelAdmin({ conGoogle }: { conGoogle: boolean }) {
  const { entrar, limpiarAviso } = useSesion();
  // Desde el celular por IP local Google no funciona: se muestra directo el respaldo con contraseña (E4).
  const googleUsable = conGoogle && !googleSoloDesdePc();
  // null = todavía no eligió: Google si está disponible (llega después de consultar al servidor)
  const [eleccion, setConClave] = useState<boolean | null>(null);
  const conClave = eleccion ?? !googleUsable;
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const login = useMutation({
    mutationFn: (datos: { usuario: string; password: string }) => pedir<RespuestaLogin>('/auth/admin', { metodo: 'POST', cuerpo: datos, conSesion: false }),
    onSuccess: entrar,
    onError: (e) => {
      setError(mensajeDeError(e));
      setPassword('');
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    limpiarAviso();
    const datos = LoginAdminSchema.safeParse({ usuario, password });
    if (!datos.success) {
      setError(datos.error.issues[0]?.message ?? 'Datos inválidos');
      return;
    }
    setError(null);
    login.mutate(datos.data);
  }

  return (
    <div className="flex flex-1 flex-col gap-5">
      <Cabecera titulo="Administración" subtitulo="Gestión, cajeras, carros de horno y reportes IA" etiqueta={googleUsable ? 'Acceso autorizado · Google' : undefined} />

      <div className="flex flex-1 flex-col justify-center gap-4">
        {googleUsable && !conClave ? (
          <div className="animate-aparecer mx-auto flex w-full max-w-sm flex-col items-center gap-3">
            <BotonGoogle volver="admin" tono="noche" texto="Continuar con Google" />
            <p className="text-center text-sm text-noche-texto-suave">Inicia sesión con tu cuenta de administrador vinculada.</p>
            <button type="button" onClick={() => setConClave(true)} className="inline-flex min-h-12 items-center rounded-ds-md px-3 text-sm font-semibold text-noche-texto-suave underline underline-offset-4 hover:text-oro">
              o entrar con usuario y contraseña
            </button>
          </div>
        ) : (
          <form onSubmit={enviar} noValidate className="animate-aparecer mx-auto flex w-full max-w-sm flex-col gap-4">
            {error && <MensajeNoche tipo="error">{error}</MensajeNoche>}
            <label className="flex flex-col gap-1.5">
              <span className="text-base font-semibold text-noche-texto">Usuario</span>
              <input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="username" autoCapitalize="none" className={ENTRADA_NOCHE} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-base font-semibold text-noche-texto">Contraseña</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className={ENTRADA_NOCHE} />
            </label>
            <BotonOro type="submit" disabled={login.isPending}>
              {login.isPending ? 'Entrando…' : 'Entrar'}
            </BotonOro>
            {googleUsable && (
              <button type="button" onClick={() => setConClave(false)} className="mx-auto inline-flex min-h-12 items-center rounded-ds-md px-3 text-sm font-semibold text-noche-texto-suave underline underline-offset-4 hover:text-oro">
                Volver a Continuar con Google
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CambioPasswordAdminSchema } from '@el-trigal/shared';
import { ErrorApi, mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { BOTON_PRINCIPAL, Campo, ENTRADA } from '../componentes/Formulario';
import { useSesion } from '../sesion/SesionProvider';

const ACTUAL_INCORRECTA = 'La contraseña actual no es correcta';

/** Cambio de contraseña del admin (SPEC-002). Se muestra dentro de Mi cuenta (SPEC-009). */
export function CambiarPassword() {
  const { salir } = useSesion();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetir, setRepetir] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState(false);

  const cambio = useMutation({
    mutationFn: (datos: { passwordActual: string; passwordNueva: string }) =>
      pedir<{ ok: true }>('/auth/admin/password', { metodo: 'PATCH', cuerpo: datos, manejar401Aqui: true }),
    onSuccess: () => {
      setExito(true);
      setActual('');
      setNueva('');
      setRepetir('');
    },
    onError: (e) => {
      // Un 401 que no sea "contraseña actual incorrecta" es sesión inválida → volver al login.
      if (e instanceof ErrorApi && e.status === 401 && e.message !== ACTUAL_INCORRECTA) {
        salir(e.message);
        return;
      }
      setError(mensajeDeError(e));
      setActual('');
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    setExito(false);
    const datos = CambioPasswordAdminSchema.safeParse({ passwordActual: actual, passwordNueva: nueva });
    if (!datos.success) {
      setError(datos.error.issues[0]?.message ?? 'Datos inválidos');
      return;
    }
    if (nueva !== repetir) {
      setError('Las contraseñas nuevas no coinciden');
      return;
    }
    setError(null);
    cambio.mutate(datos.data);
  }

  return (
    <section className="animate-entrar flex flex-col gap-4" style={{ animationDelay: '80ms' }}>
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm">
        <h2 className="text-xl font-semibold">Cambiar contraseña</h2>
        {exito && <Aviso tipo="exito">Contraseña cambiada</Aviso>}
        {error && <Aviso tipo="error">{error}</Aviso>}
        <Campo etiqueta="Contraseña actual">
          <input type="password" value={actual} onChange={(e) => setActual(e.target.value)} autoComplete="current-password" className={ENTRADA} />
        </Campo>
        <Campo etiqueta="Contraseña nueva (mínimo 8 caracteres)">
          <input type="password" value={nueva} onChange={(e) => setNueva(e.target.value)} autoComplete="new-password" className={ENTRADA} />
        </Campo>
        <Campo etiqueta="Repetir contraseña nueva">
          <input type="password" value={repetir} onChange={(e) => setRepetir(e.target.value)} autoComplete="new-password" className={ENTRADA} />
        </Campo>
        <button type="submit" disabled={cambio.isPending} className={BOTON_PRINCIPAL}>
          {cambio.isPending ? 'Guardando…' : 'Cambiar contraseña'}
        </button>
      </form>
    </section>
  );
}

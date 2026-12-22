import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { useGoogleDisponible } from '../componentes/BotonGoogle';
import { googleSoloDesdePc, mensajeErrorGoogle } from '../login/google';
import { useSesion } from '../sesion/SesionProvider';
import { Badge } from '../ui/Badge';
import { Boton } from '../ui/Boton';
import { IconoCheck } from '../ui/iconos';
import { ModalConfirmar } from '../ui/Modal';
import { CambiarPassword } from './CambiarPassword';

/** /admin/cuenta (SPEC-009 §5): vincular Google y cambiar la contraseña. */
export function PaginaMiCuenta() {
  return (
    <section className="mx-auto flex max-w-md flex-col gap-6">
      <h1 className="animate-entrar text-3xl font-bold">Mi cuenta</h1>
      <TarjetaGoogle />
      <CambiarPassword />
    </section>
  );
}

function TarjetaGoogle() {
  const { usuario, refrescar } = useSesion();
  const disponible = useGoogleDisponible();
  const [resultado, setResultado] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const vinculado = usuario?.googleVinculado ?? null;

  // Resultado del vínculo que deja el backend en el fragmento (#vinculado=1 o #error=…).
  useEffect(() => {
    const p = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (!p.has('vinculado') && !p.has('error')) return;
    window.history.replaceState(null, '', window.location.pathname);
    if (p.has('vinculado')) {
      setResultado({ tipo: 'exito', texto: 'Google vinculado. Ya puedes entrar con tu cuenta de Google.' });
      void refrescar();
    } else {
      setResultado({ tipo: 'error', texto: mensajeErrorGoogle(p.get('error') ?? '') });
    }
  }, [refrescar]);

  const vincular = useMutation({
    mutationFn: () => pedir<{ url: string }>('/auth/google/vincular', { metodo: 'POST' }),
    onSuccess: ({ url }) => window.location.assign(url),
    onError: (e) => setResultado({ tipo: 'error', texto: mensajeDeError(e) }),
  });
  const desvincular = useMutation({
    mutationFn: () => pedir<{ ok: true }>('/auth/google/vincular', { metodo: 'DELETE' }),
    onSuccess: async () => {
      setConfirmando(false);
      setResultado({ tipo: 'exito', texto: 'Google desvinculado. Entra con tu contraseña.' });
      await refrescar();
    },
    onError: (e) => {
      setConfirmando(false);
      setResultado({ tipo: 'error', texto: mensajeDeError(e) });
    },
  });

  return (
    <div className="animate-entrar flex flex-col gap-3 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm" style={{ animationDelay: '40ms' }}>
      <h2 className="text-xl font-semibold">Google</h2>
      {resultado && <Aviso tipo={resultado.tipo}>{resultado.texto}</Aviso>}
      {vinculado ? (
        <>
          <div>
            <Badge tono="exito" icono={<IconoCheck className="h-4 w-4" />}>
              Vinculado como <span className="break-all">{vinculado}</span>
            </Badge>
          </div>
          <div>
            <Boton variante="secundario" onClick={() => setConfirmando(true)}>
              Desvincular
            </Boton>
          </div>
        </>
      ) : disponible === false ? (
        <p className="text-base text-texto-suave">El ingreso con Google no está configurado en el servidor (variables GOOGLE_* en backend/.env).</p>
      ) : googleSoloDesdePc() ? (
        <p className="text-base text-texto-suave">Vincular Google: disponible solo desde la PC mientras el sistema está en la red local.</p>
      ) : (
        <>
          <p className="text-base text-texto-suave">Vincula tu cuenta de Google para entrar sin contraseña. Tu correo debe estar en ADMIN_EMAILS. La contraseña sigue funcionando.</p>
          <div>
            <Boton onClick={() => vincular.mutate()} disabled={vincular.isPending || disponible === undefined}>
              {vincular.isPending ? 'Abriendo Google…' : 'Vincular Google'}
            </Boton>
          </div>
        </>
      )}
      <ModalConfirmar
        abierto={confirmando}
        onCerrar={() => setConfirmando(false)}
        onConfirmar={() => desvincular.mutate()}
        titulo="Desvincular Google"
        mensaje="Ya no podrás entrar con Google hasta que lo vuelvas a vincular. Tu contraseña sigue funcionando."
        textoConfirmar="Desvincular"
        peligro
        ocupado={desvincular.isPending}
      />
    </div>
  );
}

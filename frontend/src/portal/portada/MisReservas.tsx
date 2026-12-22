import { Link } from 'react-router';
import { BotonGoogle, useGoogleDisponible } from '../../componentes/BotonGoogle';
import { useSesion } from '../../sesion/SesionProvider';
import { clasesBoton } from '../../ui/Boton';
import { ListaReservas } from '../reservas/ListaReservas';
import { EstadoVacio } from '../../ui/EstadoVacio';
import { IconoLista } from '../../ui/iconos';

/** Mis reservas (SPEC-010 §6.2, punto 5; datos reales de SPEC-011). */
export function MisReservas() {
  const { usuario } = useSesion();
  const googleDisponible = useGoogleDisponible();
  return (
    <section id="reservas" aria-labelledby="titulo-reservas" className="bg-superficie-hundida/60">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
        <div className="mb-8 flex flex-col gap-2">
          <p className="text-sm font-bold tracking-[0.14em] text-acento-texto uppercase">Reservas</p>
          <h2 id="titulo-reservas" className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Mis reservas
          </h2>
        </div>
        <div className="mx-auto max-w-2xl rounded-ds-xl border border-borde bg-superficie p-6 shadow-ds-md sm:p-8">
          {usuario?.rol === 'CLIENTE' ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-xl font-bold">Tus próximas reservas</h3>
                <Link to="/portal/reservar" className={clasesBoton({ tamano: 'lg' })}>
                  Nueva reserva
                </Link>
              </div>
              <ListaReservas filtro="activas" vacio={<EstadoVacio icono={<IconoLista className="h-10 w-10" />} titulo="Aún no tienes reservas" texto="Reserva tu pan y recógelo calientito." />} />
              <Link to="/portal/cuenta" className="self-start text-base font-semibold text-primario underline-offset-4 hover:underline">
                Ver historial de reservas
              </Link>
            </div>
          ) : usuario ? (
            <p className="text-center text-lg text-texto-suave">Las reservas las hacen los clientes desde su cuenta de Google.</p>
          ) : (
            <div className="flex flex-col items-center gap-4 text-center">
              <h3 className="text-2xl font-bold">Entra para reservar</h3>
              <p className="max-w-md text-lg text-texto-suave">Con tu cuenta de Google reservas tu pan y ves cuándo la cajera lo confirmó.</p>
              <div className="w-full max-w-sm">
                {googleDisponible === false ? (
                  <Link to="/portal/entrar" className="text-primario underline underline-offset-4">
                    Ver cómo entrar
                  </Link>
                ) : (
                  <BotonGoogle volver="portal" />
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

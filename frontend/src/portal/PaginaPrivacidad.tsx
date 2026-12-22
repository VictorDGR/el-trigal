import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Espiga } from '../componentes/Espiga';

/** Correo para pedir el borrado de datos (autorizado por el responsable el 22/12/2026). */
const CORREO_CONTACTO = 'gutierrez5437f@gmail.com';
const ACTUALIZADA = '22 de diciembre de 2026';

/**
 * /privacidad — Política de privacidad pública (la exige Google para publicar el ingreso con Google).
 * Describe SOLO lo que el sistema hace (SPEC-009, SPEC-010, SPEC-011, SPEC-013, SPEC-014; Constitución E6).
 */
export function PaginaPrivacidad() {
  return (
    <main className="min-h-dvh bg-fondo">
      <header className="border-b border-borde bg-superficie">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4">
          <Link to="/portal" className="flex min-h-12 items-center gap-2 text-xl font-bold">
            <Espiga className="h-9 w-9" /> El Trigal
          </Link>
          <Link to="/portal/entrar" className="ml-auto inline-flex min-h-12 items-center rounded-ds-md px-3 font-semibold text-primario underline-offset-4 hover:underline">
            Entrar
          </Link>
        </div>
      </header>

      <article className="animate-entrar mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 text-lg leading-relaxed sm:py-12">
        <div>
          <h1 className="text-4xl font-bold">Política de privacidad</h1>
          <p className="mt-2 text-base text-texto-suave">Última actualización: {ACTUALIZADA}</p>
        </div>

        <p>
          Esta página explica qué datos guarda el sistema de <strong>Panadería El Trigal</strong> cuando usas nuestra página para reservar pan, para qué los usamos y cómo puedes pedir que se borren.
        </p>

        <Seccion titulo="Responsable">
          <p>Panadería El Trigal, Potosí, Bolivia. Contacto: <Correo />.</p>
        </Seccion>

        <Seccion titulo="Qué datos guardamos">
          <ul className="flex list-disc flex-col gap-2 pl-6">
            <li>
              <strong>De tu cuenta de Google:</strong> tu nombre, tu correo y un identificador de la cuenta que Google nos entrega al iniciar sesión. Nunca vemos ni guardamos tu contraseña de Google.
            </li>
            <li>
              <strong>De tu perfil:</strong> el nombre, el número de celular y el nombre de tu tienda que escribes al registrarte.
            </li>
            <li>
              <strong>Tus reservas:</strong> qué pan pediste, cuánto, para qué día y hora, la nota que dejes y el estado de cada reserva.
            </li>
            <li>
              <strong>Tus compras:</strong> si tu cuenta se vincula con tu ficha de cliente del mostrador, las compras registradas en caja a tu nombre (fecha, panes y monto).
            </li>
          </ul>
        </Seccion>

        <Seccion titulo="Para qué los usamos">
          <ul className="flex list-disc flex-col gap-2 pl-6">
            <li>Para identificarte cuando entras a la página.</li>
            <li>Para gestionar tus reservas: recibirlas, confirmarlas y entregarlas en el mostrador.</li>
            <li>Para que tú y la panadería vean tu historial de compras.</li>
          </ul>
        </Seccion>

        <Seccion titulo="Con quién se comparten">
          <p>
            <strong>No vendemos ni compartimos tus datos con terceros.</strong> Para funcionar, el sistema está alojado en servicios de internet que guardan la información por encargo de la panadería (servidores y base de datos), y usa Google solo para que inicies sesión.
          </p>
          <p>
            La panadería usa reportes automáticos (planillas, correos y un análisis del día hecho con inteligencia artificial). Esos reportes usan <strong>solo cifras agregadas y alias</strong> como «Cliente #12». <strong>Nunca</strong> incluyen tu nombre, tu celular ni tu correo.
          </p>
        </Seccion>

        <Seccion titulo="Cómo pedir que se borren tus datos">
          <p>
            Escribe a <Correo /> desde el correo de tu cuenta, indicando que quieres borrar tus datos. Te responderemos por el mismo medio. Los registros de ventas del negocio se conservan para su control interno.
          </p>
        </Seccion>

        <p className="border-t border-borde pt-6 text-base text-texto-suave">Si cambiamos esta política, actualizaremos la fecha de arriba.</p>
      </article>
    </main>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-ds-xl border border-borde bg-superficie p-5 shadow-ds-sm sm:p-6">
      <h2 className="text-2xl font-bold">{titulo}</h2>
      {children}
    </section>
  );
}

function Correo() {
  return (
    <a href={`mailto:${CORREO_CONTACTO}`} className="font-semibold break-all text-primario underline underline-offset-4">
      {CORREO_CONTACTO}
    </a>
  );
}

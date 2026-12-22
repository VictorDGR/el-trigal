import { Link } from 'react-router';
import { formatearWhatsApp, resumirHorario, type NegocioPublicoApi } from '@el-trigal/shared';
import { Espiga } from '../../componentes/Espiga';
import { enlaceWhatsApp } from './texto';

/** Pie de la portada (SPEC-010 §6.2, punto 8) con "Acceso del personal" (§6.5). */
export function Pie({ negocio }: { negocio: NegocioPublicoApi }) {
  return (
    <footer className="bg-texto text-sobre-primario">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <span className="flex items-center gap-2 text-2xl font-bold">
            <Espiga className="h-9 w-9" /> El Trigal
          </span>
          <p className="opacity-80">Hecho en Potosí</p>
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="mb-1 font-bold">Horario</h2>
          {resumirHorario(negocio.horario).map((t) => (
            <p key={t} className="tabular-nums opacity-80">
              {t}
            </p>
          ))}
        </div>
        <div className="flex flex-col items-start gap-1">
          <h2 className="mb-1 font-bold">Contacto</h2>
          {negocio.whatsapp && (
            <a href={enlaceWhatsApp(negocio.whatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center underline-offset-4 opacity-90 hover:underline">
              WhatsApp {formatearWhatsApp(negocio.whatsapp)}
            </a>
          )}
          {negocio.direccion && <p className="opacity-80">{negocio.direccion}</p>}
          <Link to="/login" className="mt-2 inline-flex min-h-12 items-center text-sm underline-offset-4 opacity-70 hover:underline hover:opacity-100">
            Acceso del personal
          </Link>
        </div>
      </div>
      <p className="border-t border-sobre-primario/15 py-4 text-center text-sm opacity-60">
        © {new Date().getFullYear()} El Trigal · Potosí, Bolivia ·{' '}
        <Link to="/privacidad" className="underline underline-offset-4 hover:opacity-100">
          Política de privacidad
        </Link>
      </p>
    </footer>
  );
}

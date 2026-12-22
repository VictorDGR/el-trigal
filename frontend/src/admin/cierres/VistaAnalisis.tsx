import type { AnalisisApi } from '@el-trigal/shared';
import { Aviso } from '../../componentes/Aviso';
import { Badge } from '../../ui/Badge';

export const TEXTO_ANALISIS: Record<AnalisisApi['estado'], { texto: string; tono: 'aviso' | 'exito' | 'peligro' | 'neutro' }> = {
  PENDIENTE: { texto: 'Análisis pendiente', tono: 'aviso' },
  VALIDADO: { texto: 'Validado', tono: 'exito' },
  REQUIERE_REVISION: { texto: 'Requiere revisión', tono: 'peligro' },
  NO_RECIBIDO: { texto: 'No recibido', tono: 'neutro' },
};

/** Marca en el texto los números que no coinciden con las cifras del sistema (§8). */
function Resaltado({ texto, malos }: { texto: string; malos: string[] }) {
  if (malos.length === 0) return <>{texto}</>;
  const partes = texto.split(new RegExp(`(${malos.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g'));
  return (
    <>
      {partes.map((p, i) =>
        malos.includes(p) ? (
          <mark key={i} className="rounded bg-peligro-suave px-0.5 font-bold text-peligro">
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

/** Análisis de la IA con la etiqueta "Generado por IA" (E5) y las discrepancias resaltadas. */
export function VistaAnalisis({ analisis }: { analisis: AnalisisApi | null }) {
  if (!analisis) return null;
  const estado = TEXTO_ANALISIS[analisis.estado];
  const malos = analisis.discrepancias.map((d) => d.valor);
  const c = analisis.contenido;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tono="acento">Generado por IA</Badge>
        <Badge tono={estado.tono}>{estado.texto}</Badge>
        {analisis.reintentos > 0 && <span className="text-sm text-texto-suave">Reintentos: {analisis.reintentos}</span>}
      </div>
      {analisis.estado === 'REQUIERE_REVISION' && (
        <Aviso tipo="error">
          La IA citó cifras que no coinciden con las del sistema: <strong>{malos.join(', ')}</strong>. Están resaltadas abajo; confía en las cifras del sistema.
        </Aviso>
      )}
      {analisis.estado === 'PENDIENTE' && <p className="text-base text-texto-suave">Esperando el análisis de Make…</p>}
      {analisis.estado === 'NO_RECIBIDO' && <p className="text-base text-texto-suave">El análisis no llegó o llegó con un formato inválido. Puedes reintentarlo.</p>}
      {c && (
        <div className="flex flex-col gap-3 text-base">
          <p className="text-lg">
            <Resaltado texto={c.resumen_ejecutivo} malos={malos} />
          </p>
          <Bloque titulo="Hechos" items={c.hechos.map((h) => h.texto)} malos={malos} />
          <Bloque titulo="Análisis" items={c.analisis} malos={malos} />
          <div>
            <h4 className="mb-1 font-semibold">Decisiones sugeridas</h4>
            <ul className="flex flex-col gap-2">
              {c.decisiones_sugeridas.map((d, i) => (
                <li key={i} className="rounded-ds-md border border-borde bg-superficie-hundida/50 p-3">
                  <p className="font-semibold">
                    <Resaltado texto={d.accion} malos={malos} />
                  </p>
                  <p className="text-texto-suave">
                    <Resaltado texto={d.justificacion} malos={malos} />
                  </p>
                  <Badge tono={d.confianza === 'alta' ? 'exito' : d.confianza === 'media' ? 'aviso' : 'neutro'}>Confianza {d.confianza}</Badge>
                </li>
              ))}
            </ul>
          </div>
          {c.riesgos_o_alertas.length > 0 && <Bloque titulo="Riesgos o alertas" items={c.riesgos_o_alertas} malos={malos} />}
        </div>
      )}
    </div>
  );
}

function Bloque({ titulo, items, malos }: { titulo: string; items: string[]; malos: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="mb-1 font-semibold">{titulo}</h4>
      <ul className="list-disc pl-5">
        {items.map((t, i) => (
          <li key={i}>
            <Resaltado texto={t} malos={malos} />
          </li>
        ))}
      </ul>
    </div>
  );
}

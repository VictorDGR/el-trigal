import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { cx } from './cx';
import { IconoCheck } from './iconos';

type Tono = 'exito' | 'error' | 'info';
interface ToastDatos {
  id: number;
  tono: Tono;
  texto: string;
}

const Contexto = createContext<(tono: Tono, texto: string) => void>(() => {});

/**
 * Toasts para resultados SIN origen en pantalla (p. ej. sincronización de SPEC-015).
 * Las confirmaciones de acciones van en el lugar (SPEC-008 §4). Duran 4 s.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<ToastDatos[]>([]);
  const mostrar = useCallback((tono: Tono, texto: string) => {
    const id = Date.now() + Math.random();
    setLista((l) => [...l.slice(-2), { id, tono, texto }]);
    window.setTimeout(() => setLista((l) => l.filter((t) => t.id !== id)), 4000);
  }, []);
  return (
    <Contexto.Provider value={mostrar}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6">
        {lista.map((t) => (
          <div
            key={t.id}
            role={t.tono === 'error' ? 'alert' : 'status'}
            className={cx(
              'animate-entrar pointer-events-auto flex max-w-md items-center gap-2 rounded-ds-md px-4 py-3 text-base font-semibold shadow-ds-md',
              t.tono === 'exito' && 'bg-exito text-sobre-primario',
              t.tono === 'error' && 'bg-peligro text-sobre-primario',
              t.tono === 'info' && 'bg-texto text-superficie',
            )}
          >
            {t.tono === 'exito' && <IconoCheck />}
            {t.texto}
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}

export function useToast() {
  return useContext(Contexto);
}

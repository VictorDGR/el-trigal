import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { ErrorApi } from './api/cliente';
import { SesionProvider } from './sesion/SesionProvider';
import { ToastProvider } from './ui/Toast';
import '@fontsource-variable/figtree';
// SPEC-008 Etapa C: logo "EL TRIGAL" (Cinzel, licencia OFL, autoalojada: funciona sin internet)
import '@fontsource/cinzel/latin-600.css';
import '@fontsource/cinzel/latin-700.css';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // No reintentar errores del cliente (401, 403, 404…): solo fallas de red o del servidor.
      retry: (intentos, error) => intentos < 1 && !(error instanceof ErrorApi && error.status >= 400 && error.status < 500),
      refetchOnWindowFocus: false,
      // SPEC-015: las consultas corren aunque el navegador crea que no hay red; sin conexión usan lo guardado (conRespaldo).
      networkMode: 'always',
    },
    mutations: { networkMode: 'always' },
  },
});

const raiz = document.getElementById('root');
if (!raiz) throw new Error('No se encontró #root');

createRoot(raiz).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <SesionProvider>
          <App />
        </SesionProvider>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);

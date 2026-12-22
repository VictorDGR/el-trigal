import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ClienteApi } from '@el-trigal/shared';
import { pedir } from '../api/cliente';

/** Búsqueda de clientes con espera de ~250 ms después de dejar de escribir. */
export function useBuscarClientes(texto: string, activo = true) {
  const [q, setQ] = useState(texto.trim());
  useEffect(() => {
    const id = window.setTimeout(() => setQ(texto.trim()), 250);
    return () => window.clearTimeout(id);
  }, [texto]);
  return useQuery({
    queryKey: ['clientes', q],
    queryFn: () => pedir<ClienteApi[]>(`/clientes${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    enabled: activo,
    staleTime: 15_000,
  });
}

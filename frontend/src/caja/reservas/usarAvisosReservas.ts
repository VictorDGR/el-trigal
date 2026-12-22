import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ResumenReservasCajaApi } from '@el-trigal/shared';
import { pedir } from '../../api/cliente';
import { desbloquearSonido, guardarSonido, sonarAviso, sonidoActivado, sonidoPermitido, vibrar } from './sonido';

export const CLAVE_RESUMEN_RESERVAS = ['caja', 'reservas', 'resumen'] as const;
const CADA_MS = 15_000;
const UN_MINUTO = 60_000;

export interface AvisoReserva {
  id: number;
  texto: string;
}

/**
 * Notificaciones de reservas en la caja (SPEC-012 §4):
 * consulta cada 15 s (pausada con la pestaña oculta y al volver consulta de inmediato, R10),
 * sonido + vibración + aviso + contador + título; recordatorio si una sigue pendiente; no interrumpe una venta.
 */
export function usarAvisosReservas(ventaEnCurso: boolean) {
  const resumen = useQuery({
    queryKey: CLAVE_RESUMEN_RESERVAS,
    queryFn: () => pedir<ResumenReservasCajaApi>('/caja/reservas/resumen'),
    refetchInterval: CADA_MS,
    refetchIntervalInBackground: false, // con la pestaña oculta no consulta
  });
  const { refetch } = resumen;

  // Al volver a estar visible: consulta de inmediato (el intervalo se reanuda solo).
  useEffect(() => {
    const alCambiar = () => {
      if (document.visibilityState === 'visible') void refetch();
    };
    document.addEventListener('visibilitychange', alCambiar);
    return () => document.removeEventListener('visibilitychange', alCambiar);
  }, [refetch]);

  const [sonido, setSonido] = useState(sonidoActivado);
  const [permitido, setPermitido] = useState(sonidoPermitido);
  const [aviso, setAviso] = useState<AvisoReserva | null>(null);
  const [avisoEnEspera, setAvisoEnEspera] = useState<AvisoReserva | null>(null);
  const ultimaVista = useRef<number | null>(null);
  const ultimoRecordatorio = useRef(0);
  const sonidoRef = useRef(sonido);
  sonidoRef.current = sonido;

  // El primer toque en cualquier parte habilita el sonido (regla de los navegadores).
  useEffect(() => {
    if (permitido) return;
    const alTocar = () => void desbloquearSonido().then(setPermitido);
    document.addEventListener('pointerdown', alTocar);
    return () => document.removeEventListener('pointerdown', alTocar);
  }, [permitido]);

  const avisar = useCallback(() => {
    if (sonidoRef.current) sonarAviso();
    vibrar();
  }, []);

  const datos = resumen.data;
  useEffect(() => {
    if (!datos) return;
    // Reserva nueva (la primera carga solo memoriza, no suena).
    const ultima = datos.ultima;
    if (ultima && ultimaVista.current !== null && ultima.id > ultimaVista.current) {
      avisar();
      const nuevo = { id: ultima.id, texto: `Nueva reserva · ${ultima.cliente} · ${ultima.resumen} · para las ${ultima.hora}` };
      if (ventaEnCurso) setAvisoEnEspera(nuevo);
      else setAviso(nuevo);
      ultimoRecordatorio.current = Date.now();
    }
    if (ultima && (ultimaVista.current === null || ultima.id > ultimaVista.current)) ultimaVista.current = ultima.id;
    if (!ultima && ultimaVista.current === null) ultimaVista.current = 0;

    // Recordatorio: una pendiente con más de N minutos suena una vez por minuto.
    if (datos.pendienteMasAntigua) {
      const espera = Date.now() - new Date(datos.pendienteMasAntigua).getTime();
      if (espera > datos.recordatorioMin * UN_MINUTO && Date.now() - ultimoRecordatorio.current >= UN_MINUTO) {
        ultimoRecordatorio.current = Date.now();
        avisar();
      }
    }
  }, [datos, avisar, ventaEnCurso]);

  // Con una venta en curso el aviso espera a que termine (§4).
  useEffect(() => {
    if (!ventaEnCurso && avisoEnEspera) {
      setAviso(avisoEnEspera);
      setAvisoEnEspera(null);
    }
  }, [ventaEnCurso, avisoEnEspera]);

  // El aviso se va solo a los 10 s.
  useEffect(() => {
    if (!aviso) return;
    const t = window.setTimeout(() => setAviso(null), 10_000);
    return () => window.clearTimeout(t);
  }, [aviso]);

  // Título de la pestaña: "(3) El Trigal".
  const pendientes = datos?.pendientes ?? 0;
  useEffect(() => {
    const base = 'El Trigal';
    document.title = pendientes > 0 ? `(${pendientes}) ${base}` : base;
    return () => {
      document.title = base;
    };
  }, [pendientes]);

  return {
    pendientes,
    recordatorioMin: datos?.recordatorioMin ?? 5,
    faltantes: datos?.faltantes ?? [],
    aviso,
    cerrarAviso: () => setAviso(null),
    sonido,
    alternarSonido: () => {
      const nuevo = !sonidoRef.current;
      guardarSonido(nuevo);
      setSonido(nuevo);
      if (nuevo) void desbloquearSonido().then((ok) => {
        setPermitido(ok);
        if (ok) sonarAviso();
      });
    },
    necesitaToque: sonido && !permitido,
  };
}

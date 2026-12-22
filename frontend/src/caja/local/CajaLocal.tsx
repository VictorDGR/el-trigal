import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  armarVentaLocal,
  generarUuid,
  textoPendientesSalir,
  type CarroSync,
  type CatalogoSyncApi,
  type MetodoPago,
  type ModoVenta,
  type VentaSync,
} from '@el-trigal/shared';
import { ErrorApi, pedir } from '../../api/cliente';
import { obtenerUsuarioGuardado } from '../../sesion/almacen';
import { useSesion } from '../../sesion/SesionProvider';
import { almacenDelNavegador, pedirAlmacenamientoPersistente, type ElementoCola } from './almacen';
import { candadoWebLocks, INTERVALO_MS, MotorSync, type Conexion } from './motor';

/**
 * SPEC-015: estado de la caja local-first compartido por todas sus pantallas.
 * Fuera de la caja (admin) el contexto existe con valores "en línea" para que los componentes compartidos funcionen igual.
 */

let motorUnico: MotorSync | null = null;
export function motorDelNavegador(): MotorSync {
  motorUnico ??= new MotorSync(almacenDelNavegador(), pedir as never, () => Date.now(), candadoWebLocks());
  return motorUnico;
}

/**
 * Pide al servidor y guarda la respuesta en el dispositivo; sin conexión devuelve lo último guardado (§4).
 * La clave lleva el usuario: lo guardado de un cajero no se le muestra a otro.
 */
export async function conRespaldo<T>(clave: string, fn: () => Promise<T>): Promise<T> {
  const k = `respaldo:${obtenerUsuarioGuardado()?.id ?? 0}:${clave}`;
  try {
    const v = await fn();
    void almacenDelNavegador().escribir(k, v).catch(() => {});
    return v;
  } catch (e) {
    if (e instanceof ErrorApi && e.status === 0) {
      const guardado = await almacenDelNavegador().leer<T>(k).catch(() => undefined);
      if (guardado !== undefined) return guardado;
    }
    throw e;
  }
}

export interface DatosCobro {
  turnoId: number;
  lineas: { tipoPanId: number; modo: ModoVenta; valor: number }[];
  clienteId: number | null;
  metodoPago: MetodoPago;
}
export interface DatosCarroLocal {
  tipoPanId: number;
  latasCompletas: number;
  panesPorLata: number;
  panesUltimaLata: number;
}

interface CajaLocal {
  activa: boolean;
  conexion: Conexion;
  enLinea: boolean;
  sincronizando: boolean;
  necesitaSesion: boolean;
  ultimoError: string | null;
  /** Pendientes y rechazadas del cajero actual, en orden de creación. */
  elementos: ElementoCola[];
  pendientes: number;
  rechazadas: number;
  catalogo: CatalogoSyncApi | null;
  cobrar: (d: DatosCobro) => Promise<VentaSync>;
  registrarCarro: (d: DatosCarroLocal) => Promise<CarroSync>;
  sincronizarAhora: () => Promise<void>;
  quitarRechazada: (uuid: string) => Promise<void>;
}

const FUERA_DE_CAJA: CajaLocal = {
  activa: false,
  conexion: 'EN_LINEA',
  enLinea: true,
  sincronizando: false,
  necesitaSesion: false,
  ultimoError: null,
  elementos: [],
  pendientes: 0,
  rechazadas: 0,
  catalogo: null,
  cobrar: () => Promise.reject(new Error('Solo en la caja')),
  registrarCarro: () => Promise.reject(new Error('Solo en la caja')),
  sincronizarAhora: async () => {},
  quitarRechazada: async () => {},
};

const Contexto = createContext<CajaLocal>(FUERA_DE_CAJA);
export function useCajaLocal(): CajaLocal {
  return useContext(Contexto);
}

export const CLAVE_CATALOGO = ['sync-catalogo'] as const;
/** Cada cuánto se refresca el catálogo guardado mientras hay conexión. */
const REFRESCO_CATALOGO_MS = 5 * 60_000;

export function CajaLocalProvider({ children }: { children: ReactNode }) {
  const { usuario } = useSesion();
  const cajeroId = usuario?.id ?? 0;
  const qc = useQueryClient();
  const motor = motorDelNavegador();
  const [, refrescar] = useState(0);
  const [elementos, setElementos] = useState<ElementoCola[]>([]);
  const listo = useRef(false);

  const catalogo = useQuery({
    queryKey: CLAVE_CATALOGO,
    queryFn: () => conRespaldo('catalogo', () => pedir<CatalogoSyncApi>('/sync/catalogo', { timeoutMs: 8000 })),
    refetchInterval: REFRESCO_CATALOGO_MS,
    staleTime: 60_000,
  });

  const recargarCola = useCallback(async () => {
    setElementos(await motor.listar(cajeroId));
  }, [motor, cajeroId]);

  /** Tras sincronizar, la lista de ventas, el resumen del turno, el stock y los carros vienen del servidor. */
  const alSincronizar = useCallback(() => {
    for (const clave of [['ventas-turno'], ['turno-resumen'], ['stock'], ['carros']]) void qc.invalidateQueries({ queryKey: clave });
  }, [qc]);

  const sincronizar = useCallback(async () => {
    if (!cajeroId) return;
    const antes = (await motor.listar(cajeroId)).filter((e) => e.estado === 'PENDIENTE').length;
    await motor.sincronizar(cajeroId);
    await recargarCola();
    if (antes > 0) alSincronizar();
  }, [motor, cajeroId, recargarCola, alSincronizar]);

  // Arranque: desfase guardado, almacenamiento persistente, conexión y sincronización.
  useEffect(() => {
    let vivo = true;
    const quitar = motor.suscribir(() => {
      if (!vivo) return;
      refrescar((n) => n + 1);
      void recargarCola();
    });
    void (async () => {
      await motor.iniciar();
      listo.current = true;
      void pedirAlmacenamientoPersistente();
      await recargarCola();
      if (await motor.comprobarConexion()) await sincronizar();
    })();
    return () => {
      vivo = false;
      quitar();
    };
  }, [motor, recargarCola, sincronizar]);

  // §6–§7: cada 15 s se mira la conexión y, si hay pendientes, se sincroniza. También al recuperar la red.
  useEffect(() => {
    const ciclo = async () => {
      if (!listo.current) return;
      const antes = motor.estado.conexion;
      const ok = await motor.comprobarConexion();
      if (ok) {
        await sincronizar();
        if (antes !== 'EN_LINEA') void qc.invalidateQueries({ queryKey: CLAVE_CATALOGO });
      }
    };
    const id = window.setInterval(() => void ciclo(), INTERVALO_MS);
    const enLinea = () => void ciclo();
    window.addEventListener('online', enLinea);
    window.addEventListener('offline', enLinea);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', enLinea);
      window.removeEventListener('offline', enLinea);
    };
  }, [motor, sincronizar, qc]);

  const pendientes = elementos.filter((e) => e.estado === 'PENDIENTE').length;
  const rechazadas = elementos.filter((e) => e.estado === 'RECHAZADA').length;

  // §6: aviso al cerrar la pestaña con ventas sin sincronizar.
  useEffect(() => {
    if (pendientes === 0) return;
    const alSalir = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = textoPendientesSalir(pendientes);
      return e.returnValue;
    };
    window.addEventListener('beforeunload', alSalir);
    return () => window.removeEventListener('beforeunload', alSalir);
  }, [pendientes]);

  const valor = useMemo<CajaLocal>(() => {
    const cobrar = async (d: DatosCobro) => {
      const tipos = catalogo.data?.tipos ?? [];
      const t = motor.marcaDeTiempo();
      const venta = armarVentaLocal({ uuid: generarUuid(), turnoId: d.turnoId, tipos, lineas: d.lineas, clienteId: d.clienteId, metodoPago: d.metodoPago, creadaEnDispositivo: t.iso, desfaseMs: t.desfaseMs, sinConexion: !motor.enLinea });
      await motor.encolarVenta(cajeroId, venta);
      await recargarCola();
      // Con conexión sale enseguida (la cajera no nota diferencia); sin conexión queda en cola.
      if (motor.enLinea) void sincronizar();
      return venta;
    };
    const registrarCarro = async (d: DatosCarroLocal) => {
      const t = motor.marcaDeTiempo();
      const carro: CarroSync = { uuid: generarUuid(), ...d, creadoEnDispositivo: t.iso, desfaseMs: t.desfaseMs };
      await motor.encolarCarro(cajeroId, carro);
      await recargarCola();
      if (motor.enLinea) void sincronizar();
      return carro;
    };
    const quitarRechazada = async (uuid: string) => {
      await almacenDelNavegador().quitar(uuid);
      await recargarCola();
    };
    return {
      activa: true,
      conexion: motor.estado.conexion,
      enLinea: motor.estado.conexion !== 'SIN_CONEXION',
      sincronizando: motor.estado.sincronizando,
      necesitaSesion: motor.estado.necesitaSesion,
      ultimoError: motor.estado.ultimoError,
      elementos,
      pendientes,
      rechazadas,
      catalogo: catalogo.data ?? null,
      cobrar,
      registrarCarro,
      sincronizarAhora: async () => {
        if (await motor.comprobarConexion()) await sincronizar();
      },
      quitarRechazada,
    };
    // motor.estado cambia con cada aviso del motor (refrescar fuerza el render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motor, motor.estado, cajeroId, elementos, pendientes, rechazadas, catalogo.data, recargarCola, sincronizar]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

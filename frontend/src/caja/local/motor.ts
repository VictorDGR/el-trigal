import {
  generarUuid,
  INTERVALO_SYNC_MS,
  LOTE_MAXIMO_SYNC,
  medirDesfase,
  TIMEOUT_CONEXION_MS,
  type CarroSync,
  type ResultadoSyncCarro,
  type ResultadoSyncVenta,
  type SaludApi,
  type VentaSync,
} from '@el-trigal/shared';
import { ErrorApi } from '../../api/cliente';
import type { AlmacenLocal, ElementoCola } from './almacen';

/**
 * SPEC-015 §6–§7: motor de la caja local-first, sin React (se prueba con un almacén en memoria).
 * Un solo camino: toda venta y todo carro entra a la cola y sale por /api/sync/*; con conexión, enseguida.
 */

export type Conexion = 'EN_LINEA' | 'SIN_CONEXION' | 'DESCONOCIDA';

export interface EstadoMotor {
  conexion: Conexion;
  sincronizando: boolean;
  /** La sesión venció (401): hay que volver a entrar con el PIN para sincronizar. */
  necesitaSesion: boolean;
  ultimoError: string | null;
}

type Pedir = <T>(ruta: string, opciones?: { metodo?: 'GET' | 'POST'; cuerpo?: unknown; conSesion?: boolean; timeoutMs?: number }) => Promise<T>;
/** Ejecuta `fn` con un candado entre pestañas; devuelve false si otra pestaña lo tiene. */
type ConCandado = (nombre: string, fn: () => Promise<void>) => Promise<boolean>;

const CLAVE_DESFASE = 'desfaseMs';
const CLAVE_DISPOSITIVO = 'dispositivoId';
const VENCE_CANDADO_MS = 60_000;
const TIMEOUT_LOTE_MS = 20_000;

export class MotorSync {
  estado: EstadoMotor = { conexion: 'DESCONOCIDA', sincronizando: false, necesitaSesion: false, ultimoError: null };
  /** Diferencia con la hora del servidor medida en la última conexión exitosa (L2/L3). null = nunca medida. */
  desfaseMs: number | null = null;
  private dispositivo = 'Caja';
  private ultimoOrden = 0;
  private oyentes = new Set<() => void>();
  private readonly idPestana = generarUuid();

  constructor(
    private readonly almacen: AlmacenLocal,
    private readonly pedir: Pedir,
    private readonly ahora: () => number = () => Date.now(),
    private readonly conCandado?: ConCandado,
  ) {}

  async iniciar(): Promise<void> {
    this.desfaseMs = (await this.almacen.leer<number>(CLAVE_DESFASE)) ?? null;
    let id = await this.almacen.leer<string>(CLAVE_DISPOSITIVO);
    if (!id) {
      id = generarUuid();
      await this.almacen.escribir(CLAVE_DISPOSITIVO, id);
    }
    this.dispositivo = `Caja ${id.slice(0, 8)}`;
  }

  suscribir(fn: () => void): () => void {
    this.oyentes.add(fn);
    return () => this.oyentes.delete(fn);
  }
  private cambiar(parcial: Partial<EstadoMotor>): void {
    this.estado = { ...this.estado, ...parcial };
    for (const fn of this.oyentes) fn();
  }

  get enLinea(): boolean {
    return this.estado.conexion === 'EN_LINEA';
  }

  /** §6: no basta navigator.onLine. Consulta /api/salud (5 s) y mide el desfase del reloj. */
  async comprobarConexion(): Promise<boolean> {
    const antes = this.ahora();
    try {
      const s = await this.pedir<SaludApi>('/salud', { conSesion: false, timeoutMs: TIMEOUT_CONEXION_MS });
      this.desfaseMs = medirDesfase(antes, this.ahora(), s.horaServidor);
      await this.almacen.escribir(CLAVE_DESFASE, this.desfaseMs);
      this.cambiar({ conexion: 'EN_LINEA' });
      return true;
    } catch {
      this.cambiar({ conexion: 'SIN_CONEXION' });
      return false;
    }
  }

  /** Hora del dispositivo para lo que se crea ahora (con el desfase conocido en este momento). */
  marcaDeTiempo(): { iso: string; desfaseMs: number | null } {
    return { iso: new Date(this.ahora()).toISOString(), desfaseMs: this.desfaseMs };
  }

  private siguienteOrden(): number {
    this.ultimoOrden = Math.max(this.ahora(), this.ultimoOrden + 1);
    return this.ultimoOrden;
  }

  async encolarVenta(cajeroId: number, datos: VentaSync): Promise<void> {
    await this.almacen.guardar({ tipo: 'VENTA', uuid: datos.uuid, cajeroId, orden: this.siguienteOrden(), estado: 'PENDIENTE', datos });
    this.cambiar({});
  }
  async encolarCarro(cajeroId: number, datos: CarroSync): Promise<void> {
    await this.almacen.guardar({ tipo: 'CARRO', uuid: datos.uuid, cajeroId, orden: this.siguienteOrden(), estado: 'PENDIENTE', datos });
    this.cambiar({});
  }

  listar(cajeroId?: number): Promise<ElementoCola[]> {
    return this.almacen.listar(cajeroId);
  }

  /**
   * §7: envía lo pendiente de un cajero en lotes de hasta 50, en orden. Solo una pestaña a la vez.
   * Devuelve false si no se pudo (sin conexión, sesión vencida u otra pestaña sincronizando).
   */
  async sincronizar(cajeroId: number): Promise<boolean> {
    const pendientes = (await this.almacen.listar(cajeroId)).filter((e) => e.estado === 'PENDIENTE');
    if (pendientes.length === 0) return true;
    let completo = false;
    const trabajo = async () => {
      this.cambiar({ sincronizando: true, ultimoError: null });
      try {
        // Se relee dentro del candado: otra pestaña pudo haber sincronizado mientras tanto.
        const cola = (await this.almacen.listar(cajeroId)).filter((e) => e.estado === 'PENDIENTE');
        completo = (await this.enviar(cajeroId, cola.filter((e) => e.tipo === 'VENTA'), '/sync/ventas', 'ventas')) && (await this.enviar(cajeroId, cola.filter((e) => e.tipo === 'CARRO'), '/sync/carros', 'carros'));
      } finally {
        this.cambiar({ sincronizando: false });
      }
    };
    const tomado = this.conCandado ? await this.conCandado('el-trigal-sync', trabajo) : await this.conCandadoIdb(trabajo);
    return tomado && completo;
  }

  private async conCandadoIdb(fn: () => Promise<void>): Promise<boolean> {
    if (!(await this.almacen.tomarCandado('sync', this.idPestana, VENCE_CANDADO_MS, this.ahora()))) return false;
    try {
      await fn();
    } finally {
      await this.almacen.soltarCandado('sync', this.idPestana);
    }
    return true;
  }

  private async enviar(cajeroId: number, elementos: ElementoCola[], ruta: string, campo: 'ventas' | 'carros'): Promise<boolean> {
    for (let i = 0; i < elementos.length; i += LOTE_MAXIMO_SYNC) {
      const lote = elementos.slice(i, i + LOTE_MAXIMO_SYNC);
      let resultados: (ResultadoSyncVenta | ResultadoSyncCarro)[];
      try {
        resultados = await this.pedir<(ResultadoSyncVenta | ResultadoSyncCarro)[]>(ruta, {
          metodo: 'POST',
          cuerpo: { cajeroId, dispositivo: this.dispositivo, [campo]: lote.map((e) => e.datos) },
          timeoutMs: TIMEOUT_LOTE_MS,
        });
      } catch (e) {
        await this.alFallar(e, lote);
        return false;
      }
      this.cambiar({ conexion: 'EN_LINEA', necesitaSesion: false });
      for (const r of resultados) {
        const el = lote.find((x) => x.uuid === r.uuid);
        if (!el) continue;
        if (r.estado === 'RECHAZADA') await this.almacen.guardar({ ...el, estado: 'RECHAZADA', motivo: r.motivo ?? 'Rechazada por el servidor' } as ElementoCola);
        else await this.almacen.quitar(el.uuid); // GUARDADA o YA_EXISTIA: el servidor ya la tiene
      }
      this.cambiar({});
    }
    return true;
  }

  private async alFallar(e: unknown, lote: ElementoCola[]): Promise<void> {
    if (!(e instanceof ErrorApi) || e.status === 0) {
      this.cambiar({ conexion: 'SIN_CONEXION' });
      return;
    }
    if (e.status === 401) {
      this.cambiar({ necesitaSesion: true, conexion: 'EN_LINEA' });
      return;
    }
    if (e.status === 400) {
      // Datos que el servidor no acepta ni para revisar: quedan en rojo en el dispositivo (nunca se borran en silencio).
      for (const el of lote) await this.almacen.guardar({ ...el, estado: 'RECHAZADA', motivo: e.message, soloLocal: true } as ElementoCola);
      this.cambiar({ conexion: 'EN_LINEA', ultimoError: e.message });
      return;
    }
    this.cambiar({ conexion: e.status >= 500 ? 'SIN_CONEXION' : 'EN_LINEA', ultimoError: e.message });
  }
}

export const INTERVALO_MS = INTERVALO_SYNC_MS;

/** Web Locks si el navegador los da (HTTPS o localhost); si no, el motor usa el candado de IndexedDB. */
export function candadoWebLocks(): ConCandado | undefined {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (!locks?.request) return undefined;
  return async (nombre, fn) => (await locks.request(nombre, { ifAvailable: true }, async (l) => (l ? (await fn(), true) : false))) as boolean;
}

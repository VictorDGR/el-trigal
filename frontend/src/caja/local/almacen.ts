import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CarroApi, CarroSync, VentaApi, VentaSync } from '@el-trigal/shared';

/**
 * SPEC-015 §3: todo se guarda primero en el dispositivo. Este módulo es la única puerta a IndexedDB.
 * `AlmacenLocal` es una interfaz para poder probar el motor sin navegador (almacén en memoria).
 */

export type EstadoLocal = 'PENDIENTE' | 'RECHAZADA';

export type ElementoCola =
  | { tipo: 'VENTA'; uuid: string; cajeroId: number; orden: number; estado: EstadoLocal; datos: VentaSync; motivo?: string; soloLocal?: boolean; resultado?: VentaApi }
  | { tipo: 'CARRO'; uuid: string; cajeroId: number; orden: number; estado: EstadoLocal; datos: CarroSync; motivo?: string; soloLocal?: boolean; resultado?: CarroApi };

export interface AlmacenLocal {
  /** Elementos (pendientes y rechazados) de un cajero o de todos, en el orden en que se crearon. */
  listar(cajeroId?: number): Promise<ElementoCola[]>;
  guardar(e: ElementoCola): Promise<void>;
  quitar(uuid: string): Promise<void>;
  leer<T>(clave: string): Promise<T | undefined>;
  escribir(clave: string, valor: unknown): Promise<void>;
  /**
   * Candado entre pestañas (§7) cuando no hay Web Locks (por http://IP el navegador no los da).
   * Leer y escribir en la misma transacción de IndexedDB lo hace atómico.
   */
  tomarCandado(nombre: string, duenoId: string, venceEnMs: number, ahoraMs: number): Promise<boolean>;
  soltarCandado(nombre: string, duenoId: string): Promise<void>;
}

interface EsquemaCaja extends DBSchema {
  cola: { key: string; value: ElementoCola; indexes: { cajeroId: number } };
  datos: { key: string; value: unknown };
}

const NOMBRE_BD = 'el-trigal-caja';

class AlmacenIdb implements AlmacenLocal {
  private bd: Promise<IDBPDatabase<EsquemaCaja>>;

  constructor() {
    this.bd = openDB<EsquemaCaja>(NOMBRE_BD, 1, {
      upgrade(bd) {
        const cola = bd.createObjectStore('cola', { keyPath: 'uuid' });
        cola.createIndex('cajeroId', 'cajeroId');
        bd.createObjectStore('datos');
      },
    });
  }

  async listar(cajeroId?: number): Promise<ElementoCola[]> {
    const bd = await this.bd;
    const filas = cajeroId === undefined ? await bd.getAll('cola') : await bd.getAllFromIndex('cola', 'cajeroId', cajeroId);
    return filas.sort((a, b) => a.orden - b.orden);
  }
  async guardar(e: ElementoCola): Promise<void> {
    await (await this.bd).put('cola', e);
  }
  async quitar(uuid: string): Promise<void> {
    await (await this.bd).delete('cola', uuid);
  }
  async leer<T>(clave: string): Promise<T | undefined> {
    return (await (await this.bd).get('datos', clave)) as T | undefined;
  }
  async escribir(clave: string, valor: unknown): Promise<void> {
    await (await this.bd).put('datos', valor, clave);
  }
  async tomarCandado(nombre: string, duenoId: string, venceEnMs: number, ahoraMs: number): Promise<boolean> {
    const tx = (await this.bd).transaction('datos', 'readwrite');
    const actual = (await tx.store.get(`candado:${nombre}`)) as { dueno: string; hasta: number } | undefined;
    if (actual && actual.dueno !== duenoId && actual.hasta > ahoraMs) {
      await tx.done;
      return false;
    }
    await tx.store.put({ dueno: duenoId, hasta: ahoraMs + venceEnMs }, `candado:${nombre}`);
    await tx.done;
    return true;
  }
  async soltarCandado(nombre: string, duenoId: string): Promise<void> {
    const tx = (await this.bd).transaction('datos', 'readwrite');
    const actual = (await tx.store.get(`candado:${nombre}`)) as { dueno: string } | undefined;
    if (actual?.dueno === duenoId) await tx.store.delete(`candado:${nombre}`);
    await tx.done;
  }
}

/** Almacén en memoria (pruebas). */
export class AlmacenMemoria implements AlmacenLocal {
  cola = new Map<string, ElementoCola>();
  datos = new Map<string, unknown>();
  async listar(cajeroId?: number) {
    return [...this.cola.values()].filter((e) => cajeroId === undefined || e.cajeroId === cajeroId).sort((a, b) => a.orden - b.orden);
  }
  async guardar(e: ElementoCola) {
    this.cola.set(e.uuid, structuredClone(e));
  }
  async quitar(uuid: string) {
    this.cola.delete(uuid);
  }
  async leer<T>(clave: string) {
    return this.datos.get(clave) as T | undefined;
  }
  async escribir(clave: string, valor: unknown) {
    this.datos.set(clave, valor);
  }
  async tomarCandado(nombre: string, duenoId: string, venceEnMs: number, ahoraMs: number) {
    const a = this.datos.get(`candado:${nombre}`) as { dueno: string; hasta: number } | undefined;
    if (a && a.dueno !== duenoId && a.hasta > ahoraMs) return false;
    this.datos.set(`candado:${nombre}`, { dueno: duenoId, hasta: ahoraMs + venceEnMs });
    return true;
  }
  async soltarCandado(nombre: string, duenoId: string) {
    const a = this.datos.get(`candado:${nombre}`) as { dueno: string } | undefined;
    if (a?.dueno === duenoId) this.datos.delete(`candado:${nombre}`);
  }
}

let unico: AlmacenLocal | null = null;
/** El almacén del navegador (uno por pestaña; la base es compartida). */
export function almacenDelNavegador(): AlmacenLocal {
  unico ??= new AlmacenIdb();
  return unico;
}

/** §4: pedir al navegador que no borre la cola por falta de espacio (solo con HTTPS o en localhost). */
export async function pedirAlmacenamientoPersistente(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

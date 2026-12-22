/**
 * Base de datos en memoria para las pruebas: implementa solo lo que usa el backend de Prisma.
 * Así las pruebas no tocan la base real (bloqueos, cambios de contraseña, turnos, etc.).
 */
export interface UsuarioFila {
  id: number;
  nombre: string;
  rol: 'ADMIN' | 'CAJERO' | 'CLIENTE';
  usuario: string | null;
  passwordHash: string | null;
  pinHash: string | null;
  activo: boolean;
  intentosFallidos: number;
  bloqueadoHasta: Date | null;
  creadoEn: Date;
  correo: string | null;
  googleSub: string | null;
}

export interface TurnoFila {
  id: number;
  cajeroId: number;
  estado: 'ABIERTO' | 'CERRADO';
  abiertoEn: Date;
  efectivoInicialCentavos: number;
  cerradoEn: Date | null;
  efectivoEsperadoCentavos: number | null;
  efectivoContadoCentavos: number | null;
  diferenciaCentavos: number | null;
  observacionCierre: string | null;
}

export interface VentaFila {
  id: number;
  turnoId: number;
  cajeroId: number;
  clienteId: number | null;
  fechaNegocio: Date;
  creadaEn: Date;
  totalCentavos: number;
  metodoPago: 'EFECTIVO' | 'QR';
  estadoPago: 'REGISTRADO_MANUAL' | 'CONFIRMADO_BANCO';
  estado: 'VALIDA' | 'ANULADA';
}

type Fila = { id: number } & Record<string, unknown>;
/** clave: FK en esta tabla (muchos=false) o FK en la otra tabla que apunta a esta (muchos=true). */
type Relaciones = Record<string, { tabla: () => Tabla<Fila>; clave: string; muchos?: boolean; uno?: boolean }>;

const comparable = (v: unknown) => (v instanceof Date ? v.getTime() : v);

function cumple(valor: unknown, condicion: unknown): boolean {
  if (condicion !== null && typeof condicion === 'object' && !(condicion instanceof Date)) {
    const c = condicion as Record<string, unknown>;
    const v = comparable(valor) as number;
    if ('contains' in c) {
      if (typeof valor !== 'string') return false;
      const insensible = c.mode === 'insensitive';
      const texto = insensible ? valor.toLowerCase() : valor;
      const buscado = insensible ? String(c.contains).toLowerCase() : String(c.contains);
      if (!texto.includes(buscado)) return false;
    }
    if ('equals' in c && comparable(c.equals) !== v) return false;
    if ('in' in c && !(c.in as unknown[]).includes(valor)) return false;
    if ('gte' in c && !(v >= (comparable(c.gte) as number))) return false;
    if ('gt' in c && !(v > (comparable(c.gt) as number))) return false;
    if ('lte' in c && !(v <= (comparable(c.lte) as number))) return false;
    if ('lt' in c && !(v < (comparable(c.lt) as number))) return false;
    return true;
  }
  return comparable(valor) === comparable(condicion);
}

/** Tabla genérica con un subconjunto de la API de Prisma. */
export class Tabla<T extends Fila> {
  filas: T[] = [];
  private siguienteId = 1;
  relaciones: Relaciones = {};

  constructor(private readonly porDefecto: () => Partial<T>) {}

  agregar(datos: Partial<T>): T {
    const fila = { ...this.porDefecto(), ...datos, id: this.siguienteId++ } as T;
    this.filas.push(fila);
    return fila;
  }

  buscar(id: number): T {
    const f = this.filas.find((x) => x.id === id);
    if (!f) throw new Error(`Fila ${id} no existe`);
    return f;
  }

  private filtrar(where: Record<string, unknown> = {}): T[] {
    const coincide = (f: T, w: Record<string, unknown>): boolean =>
      Object.entries(w).every(([k, cond]) => {
        if (cond === undefined) return true;
        if (k === 'OR') return (cond as Record<string, unknown>[]).some((sub) => coincide(f, sub));
        return cumple(f[k], cond);
      });
    return this.filas.filter((f) => coincide(f, where));
  }

  proyectar(fila: T, args: { select?: Record<string, unknown>; include?: Record<string, unknown> }): Record<string, unknown> {
    const resolverRelacion = (nombre: string, sub: unknown) => {
      const rel = this.relaciones[nombre];
      if (!rel) throw new Error(`Relación ${nombre} no definida en el falso`);
      const opciones = (sub && typeof sub === 'object' ? sub : {}) as {
        select?: Record<string, unknown>;
        include?: Record<string, unknown>;
        orderBy?: Record<string, 'asc' | 'desc'>;
        take?: number;
      };
      if (rel.uno) {
        // Relación 1 a 1 leída desde el lado sin clave foránea (p. ej. cierreDia.analisis).
        const hijo = rel.tabla().filas.find((x) => x[rel.clave] === fila.id);
        return hijo ? rel.tabla().proyectar(hijo, opciones) : null;
      }
      if (rel.muchos) {
        const hijos = rel.tabla().ordenar(rel.tabla().filas.filter((x) => x[rel.clave] === fila.id), opciones.orderBy);
        return hijos.slice(0, opciones.take ?? hijos.length).map((x) => rel.tabla().proyectar(x, opciones));
      }
      const destino = rel.tabla().filas.find((x) => x.id === fila[rel.clave]);
      if (!destino) return null;
      return rel.tabla().proyectar(destino, opciones);
    };
    if (args.select) {
      const r: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(args.select)) {
        if (!v) continue;
        r[k] = typeof v === 'object' ? resolverRelacion(k, v) : fila[k];
      }
      return r;
    }
    const r: Record<string, unknown> = { ...fila };
    for (const [k, v] of Object.entries(args.include ?? {})) if (v) r[k] = resolverRelacion(k, v);
    return r;
  }

  ordenar(filas: T[], orderBy?: Record<string, 'asc' | 'desc'> | Record<string, 'asc' | 'desc'>[]): T[] {
    const criterios = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []).flatMap((o) => Object.entries(o));
    return [...filas].sort((a, b) => {
      for (const [campo, dir] of criterios) {
        const x = comparable(a[campo]) as number | string;
        const y = comparable(b[campo]) as number | string;
        if (x !== y) return (x < y ? -1 : 1) * (dir === 'desc' ? -1 : 1);
      }
      return 0;
    });
  }

  findUnique = async (args: { where: Record<string, unknown>; select?: Record<string, unknown>; include?: Record<string, unknown> }) => {
    const f = this.filtrar(args.where)[0];
    return f ? this.proyectar(f, args) : null;
  };

  findFirst = async (args: {
    where?: Record<string, unknown>;
    select?: Record<string, unknown>;
    include?: Record<string, unknown>;
    orderBy?: Record<string, 'asc' | 'desc'>;
  }) => {
    const f = this.ordenar(this.filtrar(args.where), args.orderBy)[0];
    return f ? this.proyectar(f, args) : null;
  };

  findMany = async (
    args: {
      where?: Record<string, unknown>;
      select?: Record<string, unknown>;
      include?: Record<string, unknown>;
      orderBy?: Record<string, 'asc' | 'desc'> | Record<string, 'asc' | 'desc'>[];
      take?: number;
    } = {},
  ) => {
    const r = this.ordenar(this.filtrar(args.where), args.orderBy);
    return r.slice(0, args.take ?? r.length).map((f) => this.proyectar(f, args));
  };

  count = async (args: { where?: Record<string, unknown> } = {}) => this.filtrar(args.where).length;

  updateMany = async (args: { where?: Record<string, unknown>; data: Record<string, unknown> }) => {
    const filas = this.filtrar(args.where);
    for (const f of filas) for (const [k, v] of Object.entries(args.data)) if (v !== undefined) (f as Record<string, unknown>)[k] = v;
    return { count: filas.length };
  };

  create = async (args: { data: Partial<T>; select?: Record<string, unknown>; include?: Record<string, unknown> }) => {
    const propios: Record<string, unknown> = {};
    const hijos: [string, Record<string, unknown>[]][] = [];
    for (const [k, v] of Object.entries(args.data as Record<string, unknown>)) {
      if (this.relaciones[k]?.muchos && v && typeof v === 'object' && 'create' in v) hijos.push([k, (v as { create: Record<string, unknown>[] }).create]);
      else propios[k] = v;
    }
    const fila = this.agregar(propios as Partial<T>);
    for (const [k, lista] of hijos) {
      const rel = this.relaciones[k]!;
      for (const h of lista) rel.tabla().agregar({ ...h, [rel.clave]: fila.id } as Partial<Fila>);
    }
    return this.proyectar(fila, args);
  };

  delete = async (args: { where: { id: number } }) => {
    const f = this.buscar(args.where.id);
    this.filas = this.filas.filter((x) => x.id !== f.id);
    return { ...f };
  };

  update = async (args: {
    where: { id: number };
    data: Record<string, unknown>;
    select?: Record<string, unknown>;
    include?: Record<string, unknown>;
  }) => {
    const f = this.buscar(args.where.id) as Record<string, unknown>;
    for (const [k, v] of Object.entries(args.data)) {
      if (v !== null && typeof v === 'object' && 'increment' in (v as object)) {
        f[k] = (f[k] as number) + (v as { increment: number }).increment;
      } else if (v !== undefined) {
        f[k] = v;
      }
    }
    return this.proyectar(f as T, args);
  };
}

export class PrismaFalso {
  usuario = new Tabla<UsuarioFila & Fila>(() => ({
    usuario: null,
    passwordHash: null,
    pinHash: null,
    activo: true,
    intentosFallidos: 0,
    bloqueadoHasta: null,
    creadoEn: new Date(),
    correo: null,
    googleSub: null,
  }));

  turno = new Tabla<TurnoFila & Fila>(() => ({
    estado: 'ABIERTO',
    abiertoEn: new Date(),
    cerradoEn: null,
    efectivoEsperadoCentavos: null,
    efectivoContadoCentavos: null,
    diferenciaCentavos: null,
    observacionCierre: null,
    esAjuste: false,
  }));

  venta = new Tabla<VentaFila & Fila>(() => ({
    clienteId: null,
    reservaId: null,
    fechaNegocio: new Date(),
    creadaEn: new Date(),
    estadoPago: 'REGISTRADO_MANUAL',
    estado: 'VALIDA',
    // SPEC-015
    uuid: null,
    origen: 'ONLINE',
    creadaEnDispositivo: null,
    sincronizadaEn: null,
    diferenciaPrecio: false,
    diferenciaPrecioCentavos: null,
    sincronizadaTrasCierre: false,
    relojDudoso: false,
  }));

  tipoPan = new Tabla<Fila>(() => ({ vendajePorcentaje: 0, umbralVendajeCentavos: 0, activo: true }));
  cliente = new Tabla<Fila>(() => ({ celular: null, ciNit: null, direccionTienda: null, creadoEn: new Date() }));
  lineaVenta = new Tabla<Fila>(() => ({}));
  carro = new Tabla<Fila>(() => ({ panesUltimaLata: 0, registradoEn: new Date(), uuid: null, creadoEnDispositivo: null, sincronizadoEn: null, sincronizadoTrasCierre: false, relojDudoso: false }));
  solicitudAnulacion = new Tabla<Fila>(() => ({
    estado: 'PENDIENTE',
    resueltaPorId: null,
    resueltaEn: null,
    comentarioAdmin: null,
    creadaEn: new Date(),
  }));

  // SPEC-009
  perfilCliente = new Tabla<Fila>(() => ({ clienteId: null, creadoEn: new Date(), actualizadoEn: new Date() }));
  solicitudVinculo = new Tabla<Fila>(() => ({
    nota: null,
    estado: 'PENDIENTE',
    clienteId: null,
    resueltaPorId: null,
    resueltaEn: null,
    comentarioAdmin: null,
    creadaEn: new Date(),
  }));

  // SPEC-010
  configuracionNegocio = new Tabla<Fila>(() => ({
    direccion: null,
    enlaceMaps: null,
    whatsapp: null,
    actualizadoEn: new Date(),
    actualizadoPorId: null,
    reservasActivas: true,
    reservaMaxPanes: 200,
    reservaAnticipacionMin: 30,
    reservaDiasMaximos: 1,
    reservaToleranciaMin: 30,
    reservaCancelarHastaMin: 30,
    reservaMaxActivasPorDia: 2,
    reservaCupoFuturo: {},
  }));
  // SPEC-011
  reserva = new Tabla<Fila>(() => ({
    estado: 'PENDIENTE',
    nota: null,
    creadaEn: new Date(),
    confirmadaEn: null,
    confirmadaPorId: null,
    cerradaEn: null,
    cerradaPorId: null,
    motivo: null,
    listoA: null,
    notaCajera: null,
    confirmadaConCambios: false,
    ventaId: null,
  }));
  lineaReserva = new Tabla<Fila>(() => ({ cantidadPedida: null }));
  historialReserva = new Tabla<Fila>(() => ({ estadoAnterior: null, usuarioId: null, motivo: null, creadaEn: new Date() }));
  fotoNegocio = new Tabla<Fila>(() => ({ tipoPanId: null, orden: 0, creadaEn: new Date(), creadaPorId: null }));

  // SPEC-013
  envioExterno = new Tabla<Fila>(() => ({ subtipo: null, estado: 'PENDIENTE', intentos: 0, siguienteIntento: new Date(), ultimoError: null, codigoRespuesta: null, creadoEn: new Date(), enviadoEn: null }));
  configuracionAutomatizacion = new Tabla<Fila>(() => ({}));
  resumenParcial = new Tabla<Fila>(() => ({ creadoEn: new Date() }));
  // SPEC-014
  cierreDia = new Tabla<Fila>(() => ({ estado: 'VIGENTE', forzado: false, creadoPorId: null, creadoEn: new Date(), reabiertoEn: null, reabiertoPorId: null, motivoReapertura: null, envioExternoId: null }));
  analisisIA = new Tabla<Fila>(() => ({ cierreDiaId: null, resumenParcialId: null, estado: 'PENDIENTE', contenido: null, discrepancias: null, reintentos: 0, recibidoEn: null, creadoEn: new Date() }));

  // SPEC-015
  historialPrecio = new Tabla<Fila>(() => ({ vigenteHasta: null, cambiadoPorId: null }));
  sincronizacionRechazo = new Tabla<Fila>(() => ({ dispositivo: null, creadoEn: new Date(), resuelto: false, resueltoPorId: null, resueltoEn: null, notaResolucion: null, ventaId: null }));

  /** Imita pg_try_advisory_xact_lock: tomado hasta que termina la transacción que lo pidió. */
  private candadoOutbox = false;

  /** Cuántas veces se pidió el candado de turno (para verificar que se usa). */
  candadosPedidos = 0;

  constructor() {
    this.turno.relaciones = { cajero: { tabla: () => this.usuario as unknown as Tabla<Fila>, clave: 'cajeroId' } };
    const usuarios = () => this.usuario as unknown as Tabla<Fila>;
    const ventas = () => this.venta as unknown as Tabla<Fila>;
    this.venta.relaciones = {
      lineas: { tabla: () => this.lineaVenta, clave: 'ventaId', muchos: true },
      cajero: { tabla: usuarios, clave: 'cajeroId' },
      cliente: { tabla: () => this.cliente, clave: 'clienteId' },
      solicitudesAnulacion: { tabla: () => this.solicitudAnulacion, clave: 'ventaId', muchos: true },
    };
    this.solicitudAnulacion.relaciones = {
      venta: { tabla: ventas, clave: 'ventaId' },
      solicitadaPor: { tabla: usuarios, clave: 'solicitadaPorId' },
      resueltaPor: { tabla: usuarios, clave: 'resueltaPorId' },
    };
    this.perfilCliente.relaciones = {
      usuario: { tabla: usuarios, clave: 'usuarioId' },
      solicitudes: { tabla: () => this.solicitudVinculo, clave: 'perfilId', muchos: true },
    };
    this.solicitudVinculo.relaciones = { perfil: { tabla: () => this.perfilCliente, clave: 'perfilId' } };
    this.reserva.relaciones = {
      lineas: { tabla: () => this.lineaReserva, clave: 'reservaId', muchos: true },
      cliente: { tabla: () => this.cliente, clave: 'clienteId' },
      confirmadaPor: { tabla: usuarios, clave: 'confirmadaPorId' },
      cerradaPor: { tabla: usuarios, clave: 'cerradaPorId' },
    };
    this.lineaReserva.relaciones = { tipoPan: { tabla: () => this.tipoPan, clave: 'tipoPanId' } };
    this.cierreDia.relaciones = {
      analisis: { tabla: () => this.analisisIA, clave: 'cierreDiaId', uno: true },
      envioExterno: { tabla: () => this.envioExterno, clave: 'envioExternoId' },
      creadoPor: { tabla: usuarios, clave: 'creadoPorId' },
    };
    this.resumenParcial.relaciones = {
      analisis: { tabla: () => this.analisisIA, clave: 'resumenParcialId', uno: true },
      envioExterno: { tabla: () => this.envioExterno, clave: 'envioExternoId' },
    };
    this.sincronizacionRechazo.relaciones = { cajero: { tabla: usuarios, clave: 'cajeroId' } };
    this.carro.relaciones = {
      tipoPan: { tabla: () => this.tipoPan, clave: 'tipoPanId' },
      registradoPor: { tabla: () => this.usuario as unknown as Tabla<Fila>, clave: 'registradoPorId' },
    };
  }

  // Atajos usados por las pruebas de SPEC-002
  agregar(datos: Partial<UsuarioFila> & Pick<UsuarioFila, 'nombre' | 'rol'>): UsuarioFila {
    return this.usuario.agregar(datos);
  }
  buscar(id: number): UsuarioFila {
    return this.usuario.buscar(id);
  }

  async $transaction<R>(fn: (tx: this) => Promise<R>): Promise<R> {
    const teniaCandado = this.candadoOutbox;
    try {
      return await fn(this);
    } finally {
      if (!teniaCandado) this.candadoOutbox = false;
    }
  }

  async $queryRaw(): Promise<{ ok: boolean }[]> {
    if (this.candadoOutbox) return [{ ok: false }];
    this.candadoOutbox = true;
    return [{ ok: true }];
  }

  async $executeRaw(): Promise<number> {
    this.candadosPedidos++;
    return 0;
  }

  async $disconnect(): Promise<void> {}
}

export class RelojFalso {
  private actual = new Date('2026-12-19T12:00:00Z');
  ahora(): Date {
    return new Date(this.actual);
  }
  fijar(iso: string): void {
    this.actual = new Date(iso);
  }
  avanzarMinutos(min: number): void {
    this.actual = new Date(this.actual.getTime() + min * 60_000);
  }
}

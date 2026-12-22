import { randomBytes } from 'node:crypto';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ErrorValidacion } from '../../comun/validar-con.pipe';
import { JwtService } from '@nestjs/jwt';
import type { CodigoErrorGoogle } from '@el-trigal/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { Reloj } from '../../comun/reloj';
import { AuthService } from '../auth.service';
import { MENSAJES } from '../mensajes';
import { ClienteGoogle, DatosIdToken, ErrorGoogle, URL_AUTORIZACION_GOOGLE } from './cliente-google';
import { ConfigGoogle, esCorreoAdmin, leerConfigGoogle } from './config-google';
import { DURACION_ESTADO_SEGUNDOS } from './cookie';

export const AUDIENCIA_ESTADO = 'oauth-estado';
const DESTINOS = ['portal', 'admin'] as const;
type Destino = (typeof DESTINOS)[number];
const EMISORES_GOOGLE = ['https://accounts.google.com', 'accounts.google.com'];

/** Contenido del `state` firmado (SPEC-009 §4.1). No se guarda en memoria: viaja firmado. */
interface EstadoOauth {
  nonce: string;
  volver: Destino;
  proposito: 'ingreso' | 'vincular';
  adminId?: number;
}

/** Lo que el controlador debe hacer: redirigir y poner o borrar la cookie. */
export interface Inicio {
  url: string;
  nonce: string;
  cookieSegura: boolean;
}

export interface ResultadoCallback {
  url: string;
  cookieSegura: boolean;
}

class FalloIngreso extends Error {
  constructor(readonly codigo: CodigoErrorGoogle) {
    super(codigo);
  }
}

@Injectable()
export class GoogleAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly reloj: Reloj,
    private readonly auth: AuthService,
    private readonly google: ClienteGoogle,
  ) {}

  disponible(): { disponible: boolean } {
    return { disponible: leerConfigGoogle() !== null };
  }

  /** GET /api/auth/google?volver=portal|admin */
  async iniciarIngreso(volver: unknown): Promise<Inicio> {
    const config = this.exigirConfig();
    const destino = volver === undefined ? 'portal' : volver;
    if (!DESTINOS.includes(destino as Destino)) throw new ErrorValidacion(MENSAJES.destinoNoValido);
    return this.armarInicio(config, { volver: destino as Destino, proposito: 'ingreso' });
  }

  /** POST /api/auth/google/vincular (ADMIN con sesión). */
  async iniciarVinculo(adminId: number): Promise<Inicio> {
    const config = this.exigirConfig();
    return this.armarInicio(config, { volver: 'admin', proposito: 'vincular', adminId });
  }

  /** GET /api/auth/google/callback: siempre termina en una redirección al frontend. */
  async callback(
    consulta: { code?: unknown; state?: unknown; error?: unknown },
    nonceCookie: string | undefined,
  ): Promise<ResultadoCallback> {
    const config = leerConfigGoogle();
    if (!config) throw new ServiceUnavailableException(MENSAJES.googleNoConfigurado);
    const cookieSegura = esSegura(config);
    let estado: EstadoOauth | null = null;
    try {
      estado = await this.verificarEstado(consulta.state, nonceCookie);
      if (consulta.error !== undefined) {
        throw new FalloIngreso(consulta.error === 'access_denied' ? 'cancelado' : 'google_fallo');
      }
      if (typeof consulta.code !== 'string' || consulta.code.length === 0) throw new FalloIngreso('google_fallo');

      const datos = await this.obtenerDatos(config, consulta.code, estado.nonce);
      if (estado.proposito === 'vincular') {
        await this.vincularAdmin(estado.adminId, datos);
        return { url: `${config.urlFrontend}/admin/cuenta#vinculado=1`, cookieSegura };
      }
      const token = await this.ingresar(datos);
      return { url: `${config.urlFrontend}/auth/google#token=${encodeURIComponent(token)}`, cookieSegura };
    } catch (e) {
      const codigo: CodigoErrorGoogle = e instanceof FalloIngreso ? e.codigo : 'google_fallo';
      if (!(e instanceof FalloIngreso) && !(e instanceof ErrorGoogle)) throw e;
      if (estado?.proposito === 'vincular') return { url: `${config.urlFrontend}/admin/cuenta#error=${codigo}`, cookieSegura };
      const volver = estado?.volver ?? 'portal';
      return { url: `${config.urlFrontend}/auth/google#error=${codigo}&volver=${volver}`, cookieSegura };
    }
  }

  private exigirConfig(): ConfigGoogle {
    const config = leerConfigGoogle();
    if (!config) throw new ServiceUnavailableException(MENSAJES.googleNoConfigurado);
    return config;
  }

  private async armarInicio(config: ConfigGoogle, datos: Omit<EstadoOauth, 'nonce'>): Promise<Inicio> {
    const nonce = randomBytes(24).toString('base64url');
    const contenido: EstadoOauth = { ...datos, nonce };
    const state = await this.jwt.signAsync(contenido, { audience: AUDIENCIA_ESTADO, expiresIn: DURACION_ESTADO_SEGUNDOS });
    const parametros = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      prompt: 'select_account',
    });
    return { url: `${URL_AUTORIZACION_GOOGLE}?${parametros.toString()}`, nonce, cookieSegura: esSegura(config) };
  }

  private async verificarEstado(state: unknown, nonceCookie: string | undefined): Promise<EstadoOauth> {
    if (typeof state !== 'string' || !nonceCookie) throw new FalloIngreso('estado_invalido');
    let estado: EstadoOauth;
    try {
      estado = await this.jwt.verifyAsync<EstadoOauth>(state, { audience: AUDIENCIA_ESTADO });
    } catch {
      throw new FalloIngreso('estado_invalido');
    }
    if (estado.nonce !== nonceCookie) throw new FalloIngreso('estado_invalido');
    return estado;
  }

  /** Cambia el código y valida las afirmaciones del id_token (SPEC-009 §4.1, paso 2). */
  private async obtenerDatos(config: ConfigGoogle, codigo: string, nonce: string): Promise<Required<Pick<DatosIdToken, 'sub' | 'email'>> & { nombre: string }> {
    const d = await this.google.intercambiarCodigo(config, codigo);
    const ahoraSeg = Math.floor(this.reloj.ahora().getTime() / 1000);
    const valido =
      EMISORES_GOOGLE.includes(d.iss ?? '') &&
      d.aud === config.clientId &&
      typeof d.exp === 'number' &&
      d.exp > ahoraSeg &&
      d.nonce === nonce &&
      typeof d.sub === 'string' &&
      d.sub.length > 0 &&
      typeof d.email === 'string';
    if (!valido) throw new FalloIngreso('google_fallo');
    if (d.email_verified !== true) throw new FalloIngreso('correo_no_verificado');
    const email = d.email!.trim().toLowerCase();
    const nombre = (d.name ?? '').trim().slice(0, 80) || email.split('@')[0]!;
    return { sub: d.sub!, email, nombre };
  }

  /** Decide el rol en el backend (E4) y devuelve el JWT de sesión. */
  private async ingresar(d: { sub: string; email: string; nombre: string }): Promise<string> {
    const existente = await this.prisma.usuario.findUnique({ where: { googleSub: d.sub } });

    if (esCorreoAdmin(d.email)) {
      if (!existente || existente.rol !== 'ADMIN') throw new FalloIngreso('admin_sin_vincular');
      if (!existente.activo) throw new FalloIngreso('desactivado');
      // El correo de Google pudo cambiar: se guarda el actual (el guard lo revisa en ADMIN_EMAILS).
      if (existente.correo !== d.email) await this.prisma.usuario.update({ where: { id: existente.id }, data: { correo: d.email } });
      return (await this.auth.emitirSesion(existente, 'google')).token;
    }

    if (existente) {
      if (existente.rol !== 'CLIENTE') throw new FalloIngreso('admin_sin_permiso');
      if (!existente.activo) throw new FalloIngreso('desactivado');
      return (await this.auth.emitirSesion(existente, 'google')).token;
    }

    // Cliente nuevo. Si otro usuario ya usa ese correo (caso raro), se crea sin correo.
    const ocupado = await this.prisma.usuario.findUnique({ where: { correo: d.email }, select: { id: true } });
    const nuevo = await this.prisma.usuario.create({
      data: { nombre: d.nombre, rol: 'CLIENTE', correo: ocupado ? null : d.email, googleSub: d.sub },
    });
    return (await this.auth.emitirSesion(nuevo, 'google')).token;
  }

  private async vincularAdmin(adminId: number | undefined, d: { sub: string; email: string }): Promise<void> {
    const admin = adminId ? await this.prisma.usuario.findUnique({ where: { id: adminId } }) : null;
    if (!admin || admin.rol !== 'ADMIN') throw new FalloIngreso('estado_invalido');
    if (!admin.activo) throw new FalloIngreso('desactivado');
    if (!esCorreoAdmin(d.email)) throw new FalloIngreso('vincular_no_permitido');
    const porSub = await this.prisma.usuario.findUnique({ where: { googleSub: d.sub }, select: { id: true } });
    const porCorreo = await this.prisma.usuario.findUnique({ where: { correo: d.email }, select: { id: true } });
    if ((porSub && porSub.id !== admin.id) || (porCorreo && porCorreo.id !== admin.id)) throw new FalloIngreso('vincular_ocupado');
    await this.prisma.usuario.update({ where: { id: admin.id }, data: { googleSub: d.sub, correo: d.email } });
  }
}

function esSegura(config: ConfigGoogle): boolean {
  return config.redirectUri.startsWith('https://');
}

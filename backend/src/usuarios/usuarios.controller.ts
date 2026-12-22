import { Body, Controller, Get, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import * as argon2 from 'argon2';
import {
  CrearCajeroSchema,
  EditarCajeroSchema,
  type CajeroAdmin,
  type CrearCajeroEntrada,
  type EditarCajeroEntrada,
} from '@el-trigal/shared';
import { ValidarCon } from '../comun/validar-con.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { Roles, UsuarioActual } from '../auth/decoradores';
import { eventoAuditoria } from '../outbox/eventos';
import { Reloj } from '../comun/reloj';
import type { UsuarioSesion } from '@el-trigal/shared';
import { MENSAJES } from '../auth/mensajes';

const CAMPOS_CAJERO = { id: true, nombre: true, activo: true } as const;

/** Gestión de cajeros (solo ADMIN). No se borran: se desactivan. */
@Roles('ADMIN')
@Controller('usuarios/cajeros')
export class UsuariosController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reloj: Reloj,
  ) {}

  @Get()
  listar(): Promise<CajeroAdmin[]> {
    return this.prisma.usuario.findMany({ where: { rol: 'CAJERO' }, select: CAMPOS_CAJERO, orderBy: { id: 'asc' } });
  }

  @Post()
  async crear(@Body(new ValidarCon(CrearCajeroSchema)) datos: CrearCajeroEntrada, @UsuarioActual() admin: UsuarioSesion): Promise<CajeroAdmin> {
    const pinHash = await argon2.hash(datos.pin);
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.usuario.create({ data: { nombre: datos.nombre, rol: 'CAJERO', pinHash }, select: CAMPOS_CAJERO });
      await eventoAuditoria(tx, 'CAJERO_CREADO', { usuarioId: admin.id }, { cajero: c.nombre, cajeroId: c.id }, this.reloj.ahora());
      return c;
    });
  }

  @Patch(':id')
  async editar(
    @Param('id') idTexto: string,
    @Body(new ValidarCon(EditarCajeroSchema)) datos: EditarCajeroEntrada,
    @UsuarioActual() admin: UsuarioSesion,
  ): Promise<CajeroAdmin> {
    const id = Number(idTexto);
    const cajero = Number.isInteger(id) && id > 0 ? await this.prisma.usuario.findUnique({ where: { id } }) : null;
    if (!cajero || cajero.rol !== 'CAJERO') throw new NotFoundException(MENSAJES.cajeroNoEncontrado);

    const pinHash = datos.pin !== undefined ? await argon2.hash(datos.pin) : undefined;
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.usuario.update({
        where: { id },
        data: {
          ...(datos.nombre !== undefined && { nombre: datos.nombre }),
          ...(pinHash !== undefined && { pinHash }),
          ...(datos.activo !== undefined && { activo: datos.activo }),
        },
        select: CAMPOS_CAJERO,
      });
      // SPEC-013: auditoría (nunca el PIN)
      const ahora = this.reloj.ahora();
      if (cajero.activo && datos.activo === false) await eventoAuditoria(tx, 'CAJERO_DESACTIVADO', { usuarioId: admin.id }, { cajero: c.nombre, cajeroId: c.id }, ahora);
      if (pinHash !== undefined) await eventoAuditoria(tx, 'CAJERO_PIN_CAMBIADO', { usuarioId: admin.id }, { cajero: c.nombre, cajeroId: c.id }, ahora);
      return c;
    });
  }
}

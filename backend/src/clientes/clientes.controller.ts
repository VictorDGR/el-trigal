import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  BuscarClientesSchema,
  CrearClienteSchema,
  EditarClienteSchema,
  type BuscarClientes,
  type ClienteApi,
  type ClienteConEstadisticasApi,
  type CrearClienteEntrada,
  type EditarClienteEntrada,
  type HistorialClienteApi,
  type UsuarioSesion,
} from '@el-trigal/shared';
import { ValidarCon } from '../comun/validar-con.pipe';
import { Roles, UsuarioActual } from '../auth/decoradores';
import { ClientesService } from './clientes.service';

@Controller('clientes')
export class ClientesController {
  constructor(private readonly clientes: ClientesService) {}

  @Roles('CAJERO', 'ADMIN')
  @Get()
  buscar(@Query(new ValidarCon(BuscarClientesSchema)) f: BuscarClientes): Promise<ClienteConEstadisticasApi[]> {
    return this.clientes.buscar(f.q, f.desde && f.hasta ? { desde: f.desde, hasta: f.hasta } : undefined);
  }

  @Roles('CAJERO', 'ADMIN')
  @Post()
  crear(@UsuarioActual() u: UsuarioSesion, @Body(new ValidarCon(CrearClienteSchema)) d: CrearClienteEntrada): Promise<ClienteApi> {
    return this.clientes.crear(u.id, d);
  }

  @Roles('ADMIN')
  @Patch(':id')
  editar(@Param('id') id: string, @Body(new ValidarCon(EditarClienteSchema)) d: EditarClienteEntrada): Promise<ClienteApi> {
    return this.clientes.editar(Number(id), d);
  }

  @Roles('ADMIN')
  @Get(':id/historial')
  historial(@Param('id') id: string): Promise<HistorialClienteApi & { cliente: ClienteApi }> {
    return this.clientes.historial(Number(id));
  }
}

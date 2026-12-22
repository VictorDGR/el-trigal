import { PrismaClient, Rol } from '@prisma/client';
import * as argon2 from 'argon2';
import { cupoPorDefecto, NEGOCIO_POR_DEFECTO, TipoPanSchema } from '@el-trigal/shared';

const prisma = new PrismaClient();

function variableObligatoria(nombre: string): string {
  const valor = process.env[nombre]?.trim();
  if (!valor) {
    throw new Error(`Falta la variable ${nombre} en backend/.env`);
  }
  return valor;
}

// Constitución §4.2 — datos iniciales
const TIPOS_PAN = [
  { nombre: 'Pan normal', precioCentavos: 80, vendajePorcentaje: 15, umbralVendajeCentavos: 1000, panesPorLata: 20 },
  { nombre: 'Pan hamburguesa', precioCentavos: 90, vendajePorcentaje: 0, umbralVendajeCentavos: 0, panesPorLata: 18 },
].map((t) => TipoPanSchema.parse(t));

async function main(): Promise<void> {
  const adminPassword = variableObligatoria('ADMIN_PASSWORD_INICIAL');
  const cajeroPin = variableObligatoria('CAJERO_PIN_INICIAL');
  if (!/^\d{4,6}$/.test(cajeroPin)) {
    throw new Error('CAJERO_PIN_INICIAL debe tener de 4 a 6 dígitos');
  }

  for (const tipo of TIPOS_PAN) {
    // Si ya existe no se toca: los precios los administra el admin.
    const t = await prisma.tipoPan.upsert({ where: { nombre: tipo.nombre }, update: {}, create: tipo });
    // SPEC-015 §9: todo tipo de pan tiene su precio vigente en el historial.
    if ((await prisma.historialPrecio.count({ where: { tipoPanId: t.id } })) === 0) {
      await prisma.historialPrecio.create({
        data: { tipoPanId: t.id, precioCentavos: t.precioCentavos, vendajePorcentaje: t.vendajePorcentaje, umbralVendajeCentavos: t.umbralVendajeCentavos, vigenteDesde: new Date("2000-01-01T00:00:00Z") },
      });
    }
  }

  await prisma.usuario.upsert({
    where: { usuario: 'admin' },
    update: {},
    create: {
      nombre: 'Administrador',
      rol: Rol.ADMIN,
      usuario: 'admin',
      passwordHash: await argon2.hash(adminPassword),
    },
  });

  // SPEC-010: configuración de la portada (si ya existe no se toca: la edita el admin).
  await prisma.configuracionNegocio.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      ...NEGOCIO_POR_DEFECTO,
      horario: NEGOCIO_POR_DEFECTO.horario as unknown as object[],
      // SPEC-011 P2: cupo diario para reservas de días futuros
      reservaCupoFuturo: cupoPorDefecto(await prisma.tipoPan.findMany({ where: { activo: true }, select: { id: true, nombre: true } })),
    },
  });

  const cajero = await prisma.usuario.findFirst({ where: { rol: Rol.CAJERO, nombre: 'Cajero 1' } });
  if (!cajero) {
    await prisma.usuario.create({
      data: { nombre: 'Cajero 1', rol: Rol.CAJERO, pinHash: await argon2.hash(cajeroPin) },
    });
  }

  const [tipos, admins, cajeros] = await Promise.all([
    prisma.tipoPan.count(),
    prisma.usuario.count({ where: { rol: Rol.ADMIN } }),
    prisma.usuario.count({ where: { rol: Rol.CAJERO } }),
  ]);
  console.log(`Seed listo: ${tipos} tipos de pan, ${admins} admin, ${cajeros} cajero(s).`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

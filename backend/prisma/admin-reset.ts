/**
 * npm run admin:reset — restablece la contraseña del usuario "admin" con ADMIN_PASSWORD_INICIAL
 * de backend/.env, pone intentosFallidos = 0 y bloqueadoHasta = null. Nunca muestra la contraseña.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { LARGO_MINIMO_PASSWORD } from '@el-trigal/shared';

const archivoEnv = join(__dirname, '..', '.env');
if (existsSync(archivoEnv)) process.loadEnvFile(archivoEnv);

async function main(): Promise<void> {
  const password = process.env.ADMIN_PASSWORD_INICIAL?.trim();
  if (!password) throw new Error('Falta ADMIN_PASSWORD_INICIAL en backend/.env');
  if (password.length < LARGO_MINIMO_PASSWORD) {
    throw new Error(`ADMIN_PASSWORD_INICIAL debe tener al menos ${LARGO_MINIMO_PASSWORD} caracteres`);
  }
  const prisma = new PrismaClient();
  try {
    const admin = await prisma.usuario.findUnique({ where: { usuario: 'admin' }, select: { id: true, rol: true } });
    if (!admin || admin.rol !== 'ADMIN') throw new Error('No existe el usuario "admin". Corre primero: npx prisma db seed');
    await prisma.usuario.update({
      where: { id: admin.id },
      data: { passwordHash: await argon2.hash(password), intentosFallidos: 0, bloqueadoHasta: null },
    });
    console.log('Listo: la contraseña del usuario "admin" ahora es la de ADMIN_PASSWORD_INICIAL (backend/.env). Intentos fallidos y bloqueo reiniciados.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(`No se pudo restablecer: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});

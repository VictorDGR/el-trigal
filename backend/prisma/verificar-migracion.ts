/**
 * SPEC-016 §8.5: compara la base local con la de la nube tabla por tabla, y los totales de ventas
 * por día de los últimos 7 días. Solo imprime números (nunca datos personales ni URLs con contraseñas).
 *
 * Uso (desde backend/):  ORIGEN_URL="<local>" DESTINO_URL="<nube directa>" npm run verificar-migracion
 * Sale con código 1 si algo no coincide.
 */
import { PrismaClient } from '@prisma/client';

async function conteos(url: string): Promise<{ tablas: Map<string, number>; ventas: Map<string, string> }> {
  const db = new PrismaClient({ datasourceUrl: url });
  try {
    const nombres = await db.$queryRawUnsafe<{ tabla: string }[]>(
      `SELECT table_name AS tabla FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations' ORDER BY 1`,
    );
    const tablas = new Map<string, number>();
    for (const { tabla } of nombres) {
      const [{ n }] = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM "${tabla.replace(/"/g, '')}"`);
      tablas.set(tabla, Number(n));
    }
    const filas = await db.$queryRawUnsafe<{ dia: Date; total: bigint; n: bigint }[]>(
      `SELECT "fechaNegocio" AS dia, COALESCE(SUM("totalCentavos"),0) AS total, count(*) AS n FROM "Venta" WHERE "fechaNegocio" >= (CURRENT_DATE - 7) GROUP BY 1 ORDER BY 1`,
    );
    const ventas = new Map(filas.map((f) => [f.dia.toISOString().slice(0, 10), `${Number(f.n)} ventas · ${Number(f.total)} centavos`]));
    return { tablas, ventas };
  } finally {
    await db.$disconnect();
  }
}

async function main(): Promise<void> {
  const origen = process.env.ORIGEN_URL?.trim();
  const destino = process.env.DESTINO_URL?.trim();
  if (!origen || !destino) {
    console.error('Faltan ORIGEN_URL (local) y DESTINO_URL (nube, conexión directa).');
    process.exit(1);
  }
  const [a, b] = await Promise.all([conteos(origen), conteos(destino)]);
  let iguales = true;
  console.log('Tabla'.padEnd(28), 'Local'.padStart(8), 'Nube'.padStart(8));
  for (const t of new Set([...a.tablas.keys(), ...b.tablas.keys()])) {
    const x = a.tablas.get(t) ?? -1;
    const y = b.tablas.get(t) ?? -1;
    if (x !== y) iguales = false;
    console.log(t.padEnd(28), String(x).padStart(8), String(y).padStart(8), x === y ? '✓' : '✗ NO COINCIDE');
  }
  console.log('\nVentas por día (últimos 7 días)');
  for (const d of new Set([...a.ventas.keys(), ...b.ventas.keys()])) {
    const x = a.ventas.get(d) ?? '—';
    const y = b.ventas.get(d) ?? '—';
    if (x !== y) iguales = false;
    console.log(d, '| local:', x, '| nube:', y, x === y ? '✓' : '✗ NO COINCIDE');
  }
  console.log(iguales ? '\n✓ Todo coincide. Se puede seguir.' : '\n✗ Hay diferencias: NO pases a producción.');
  process.exit(iguales ? 0 : 1);
}

void main();

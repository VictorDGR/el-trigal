/**
 * SPEC-016 §10: respaldo manual de la base de la nube a esta PC (pg_dump, formato custom).
 * Uso (desde backend/):  RESPALDO_URL="<nube, conexión directa>" npm run respaldo
 * Deja el archivo en backend/respaldos/el-trigal-AAAA-MM-DD-HHmm.dump (carpeta fuera del repositorio).
 * Necesita pg_dump (viene con PostgreSQL 16 instalado en la PC).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const url = process.env.RESPALDO_URL?.trim();
if (!url) {
  console.error('Falta RESPALDO_URL (conexión directa de la base en la nube).');
  process.exit(1);
}
const carpeta = join(__dirname, '..', 'respaldos');
mkdirSync(carpeta, { recursive: true });
const sello = new Date().toLocaleString('sv-SE', { timeZone: 'America/La_Paz' }).slice(0, 16).replace(' ', '-').replace(':', '');
const archivo = join(carpeta, `el-trigal-${sello}.dump`);

// La URL se lee de RESPALDO_URL (no se escribe en la consola ni queda en el historial de comandos).
const r = spawnSync('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', '--file', archivo, '--dbname', url], { stdio: 'inherit', shell: false });
if (r.error) {
  console.error('No se pudo ejecutar pg_dump. ¿Está PostgreSQL instalado y en el PATH?');
  process.exit(1);
}
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`✓ Respaldo guardado en ${archivo}`);

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { raw, type NextFunction, type Request, type Response } from 'express';
import { FiltroErrores } from './comun/filtro-errores';

export const PREFIJO_API = 'api';

/** Ruta por defecto de la build del frontend: <repo>/frontend/dist */
export const FRONTEND_DIST_POR_DEFECTO = join(__dirname, '..', '..', 'frontend', 'dist');

export interface OpcionesApp {
  /** Si se indica, sirve esta carpeta como frontend (SPA). */
  frontendDist?: string;
}

/** Configuración común de la app (la usan main.ts y las pruebas). */
export function configurarApp(app: NestExpressApplication, opciones: OpcionesApp = {}): void {
  app.setGlobalPrefix(PREFIJO_API);
  app.useGlobalFilters(new FiltroErrores());

  // SPEC-010: subida de fotos como bytes (ya optimizadas en el navegador). El tamaño fino (350 KB)
  // lo revisa el servicio; este límite solo corta envíos absurdos, con mensaje en español.
  app.use(`/${PREFIJO_API}/negocio/fotos`, raw({ type: ['image/webp', 'image/jpeg', 'image/png'], limit: '4mb' }));
  app.use((error: { type?: string; status?: number }, _req: Request, res: Response, next: NextFunction) => {
    if (error?.type === 'entity.too.large') {
      res.status(413).json({ statusCode: 413, message: 'La foto pesa demasiado (máximo 350 KB). Vuelve a elegirla para optimizarla.' });
      return;
    }
    next(error);
  });

  const dist = opciones.frontendDist;
  if (!dist) return;

  const indexHtml = join(dist, 'index.html');
  if (!existsSync(indexHtml)) {
    console.warn(`[El Trigal] No se encontró ${indexHtml}. Ejecuta "npm run build" en la raíz.`);
    return;
  }

  app.useStaticAssets(dist, { index: false });

  // SPA: cualquier GET que no sea /api devuelve index.html
  app.use((req: Request, res: Response, next: NextFunction) => {
    const esApi = req.path === `/${PREFIJO_API}` || req.path.startsWith(`/${PREFIJO_API}/`);
    if (req.method !== 'GET' || esApi) return next();
    res.sendFile(indexHtml);
  });
}

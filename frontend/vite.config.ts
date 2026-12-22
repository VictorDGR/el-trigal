import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const COLOR_TEMA = '#6f4318';
const COLOR_FONDO = '#fffbeb';

/**
 * SPEC-010 §7: WhatsApp necesita la dirección completa de la imagen de vista previa.
 * Si VITE_URL_PUBLICA está definida (en el despliegue, SPEC-016), se agrega delante de og:image y se pone og:url.
 */
function urlPublicaEnOpenGraph(urlPublica: string): Plugin {
  const base = urlPublica.replace(/\/+$/, '');
  return {
    name: 'el-trigal-open-graph',
    transformIndexHtml(html) {
      if (!base) return html;
      return html
        .replace('content="/og-el-trigal.png"', `content="${base}/og-el-trigal.png"`)
        .replace('<meta property="og:type"', `<meta property="og:url" content="${base}/" />\n    <meta property="og:type"`);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    urlPublicaEnOpenGraph(loadEnv(mode, process.cwd(), 'VITE_').VITE_URL_PUBLICA ?? ''),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'El Trigal',
        short_name: 'El Trigal',
        description: 'Panadería El Trigal: pan recién horneado en Potosí y reservas desde tu celular',
        lang: 'es-BO',
        theme_color: COLOR_TEMA,
        background_color: COLOR_FONDO,
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icono-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        // La fuente autoalojada también queda guardada para usar la app sin internet (SPEC-008)
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        // Las llamadas a la API nunca se sirven desde caché
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
  resolve: {
    alias: {
      // El frontend usa el código fuente de /shared directamente
      '@el-trigal/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
    },
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
}));

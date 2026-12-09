import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * When VITE_PUBLIC_SITE_URL is configured at build time, transforms dist/robots.txt
 * and dist/sitemap.xml to emit absolute production URLs without ever inventing a fake domain.
 */
function configureSeoBuildPlugin() {
  return {
    name: 'biovault-seo-build-urls',
    closeBundle() {
      const siteUrl = (process.env.VITE_PUBLIC_SITE_URL || '').trim().replace(/\/+$/, '');
      if (!siteUrl) return;

      const distDir = path.resolve(__dirname, 'dist');
      const sitemapPath = path.join(distDir, 'sitemap.xml');
      const robotsPath = path.join(distDir, 'robots.txt');

      if (fs.existsSync(sitemapPath)) {
        const raw = fs.readFileSync(sitemapPath, 'utf8');
        const updated = raw.replace(/<loc>(\/[^<]*)<\/loc>/g, (_m, p) => {
          const clean = p === '/' ? '/' : p;
          return `<loc>${siteUrl}${clean}</loc>`;
        });
        fs.writeFileSync(sitemapPath, updated, 'utf8');
      }

      if (fs.existsSync(robotsPath)) {
        const rawRobots = fs.readFileSync(robotsPath, 'utf8');
        if (!/^Sitemap:/m.test(rawRobots)) {
          fs.writeFileSync(robotsPath, `${rawRobots.trimEnd()}\n\nSitemap: ${siteUrl}/sitemap.xml\n`, 'utf8');
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), configureSeoBuildPlugin()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/uploads': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) {
            return 'three-vendor';
          }
          if (id.includes('/node_modules/@react-three/fiber/')) {
            return 'react-three-vendor';
          }
          if (id.includes('/node_modules/gsap/')) {
            return 'gsap-vendor';
          }
          return undefined;
        },
      },
    },
  },
});

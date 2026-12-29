/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, sep } from 'node:path';

// PDF.js's support files (character maps, standard fonts, image decoders, a colour profile), served
// at ./pdfjs/: copied into the build, and from node_modules while developing.
const PDFJS = fileURLToPath(new URL('./node_modules/pdfjs-dist/', import.meta.url));
const PDFJS_DIRS = ['cmaps', 'standard_fonts', 'wasm', 'iccs'];
const skipped = (path: string) => /quickjs/.test(path); // scripts inside PDFs never run here
function pdfjsAssets(): Plugin {
  const types: Record<string, string> = { '.wasm': 'application/wasm', '.js': 'text/javascript' };
  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, '');
        const file = join(PDFJS, rel);
        if (!PDFJS_DIRS.includes(rel.split('/')[0]) || !file.startsWith(PDFJS) || skipped(file) || !existsSync(file) || statSync(file).isDirectory()) return next();
        res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
    writeBundle(options) {
      const out = options.dir ?? 'dist';
      for (const dir of PDFJS_DIRS) cpSync(join(PDFJS, dir), join(out, 'pdfjs', dir), { recursive: true, filter: (src) => !skipped(src.split(sep).join('/')) });
    },
  };
}

// Shown in Settings, so you can tell which version a device has.
const built = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const commit = process.env.GITHUB_SHA?.slice(0, 7);

// Relative base so the build works at https://<user>.github.io/reading-app/
// (and anywhere else) without hard-coding the repo name.
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(commit ? `${built} · ${commit}` : built),
  },
  build: {
    rollupOptions: {
      // The EPUB reader runs in its own page, locked down so scripts inside books can't run.
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        reader: fileURLToPath(new URL('./reader-frame.html', import.meta.url)),
        pdf: fileURLToPath(new URL('./pdf-frame.html', import.meta.url)),
      },
    },
  },
  plugins: [
    svelte(),
    pdfjsAssets(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Reading Log',
        short_name: 'Reading',
        description: 'Personal tracker for books, manga, audiobooks and fanfics.',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#e8e9ea',
        theme_color: '#34495a',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        // .mjs: PDF.js's worker, so PDFs open offline. Its other files (./pdfjs/) are kept once used.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,webmanifest,woff2}'],
        globIgnores: ['**/node_modules/**/*', 'pdfjs/**'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
        // Opens the book when a reading reminder is tapped.
        importScripts: ['sw-notify.js'],
        // The barcode reader (~1 MB) is fetched on first scan, then kept for offline use.
        runtimeCaching: [
          { urlPattern: /\.wasm$/, handler: 'CacheFirst', options: { cacheName: 'wasm' } },
          { urlPattern: /\/pdfjs\//, handler: 'CacheFirst', options: { cacheName: 'pdfjs' } },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});

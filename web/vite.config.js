import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const MAIN_FONT_PRELOADS = [
  'newsreader-latin-opsz-normal',
  'newsreader-latin-opsz-italic',
  'inter-tight-latin-wght-normal',
  'ibm-plex-mono-latin-400-normal'
];

function preloadMainFonts() {
  return {
    name: 'preload-main-fonts',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle) return html;
        const preloadLinks = Object.keys(ctx.bundle)
          .filter((file) => MAIN_FONT_PRELOADS.some((needle) => file.includes(needle) && file.endsWith('.woff2')))
          .map(
            (file) =>
              `<link rel="preload" as="font" type="font/woff2" crossorigin href="/${file.replace(/^\/+/, '')}" />`
          );
        if (preloadLinks.length === 0) return html;
        return html.replace('</head>', `    ${preloadLinks.join('\n    ')}\n  </head>`);
      }
    }
  };
}

export default defineConfig({
  plugins: [react(), preloadMainFonts()],
  server: {
    port: 5173
  }
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const MAIN_FONT_PRELOADS = [
  'newsreader-latin-400-normal',
  'newsreader-latin-400-italic',
  'inter-tight-latin-400-normal',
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
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/monaco-editor') || id.includes('node_modules/@monaco-editor')) {
            return 'monaco';
          }
          if (id.includes('node_modules/react-diff-viewer-continued')) {
            return 'diff-viewer';
          }
          if (id.includes('node_modules/dagre')) {
            return 'dagre';
          }
          if (id.includes('node_modules/framer-motion')) {
            return 'motion';
          }
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) {
            return 'react-vendor';
          }
          return undefined;
        }
      }
    }
  },
  server: {
    port: 5173
  }
});

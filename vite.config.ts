import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { apiMiddlewarePlugin } from './scripts/api-middleware.mjs';

export default defineConfig({
  plugins: [
    react(),
    apiMiddlewarePlugin(),
    {
      name: 'figtree-license',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'assets/figtree.LICENSE.txt',
          source: readFileSync('node_modules/@astryxdesign/theme-neutral/fonts/figtree.LICENSE.txt'),
        });
      },
    },
  ],
  build: {
    outDir: 'dist',
    license: { fileName: 'assets/licenses.md' },
  },
});

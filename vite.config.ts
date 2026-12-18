import { cpSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

// Vite's own public-dir copy fails on the Google Drive mirror because
// public/desktop.ini is an OS-generated cloud placeholder. Copy everything
// else ourselves and leave that file out of dist/.
function copyPublic(): Plugin {
  return {
    name: 'copy-public-without-desktop-ini',
    apply: 'build',
    closeBundle() {
      cpSync(resolve('public'), resolve('dist'), {
        recursive: true,
        filter: (src) => !src.endsWith('desktop.ini'),
      });
    },
  };
}

export default defineConfig({
  base: './',
  build: {
    copyPublicDir: false,
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks(id) {
          return id.includes('node_modules/three') ? 'three-vendor' : undefined;
        },
      },
    },
  },
  plugins: [copyPublic()],
});

import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Relative Pfade, damit die App auch unter github.io/templenator/ läuft.
export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        impressum: resolve(__dirname, 'impressum.html'),
        datenschutz: resolve(__dirname, 'datenschutz.html'),
        galerie: resolve(__dirname, 'galerie.html'),
      },
    },
  },
});

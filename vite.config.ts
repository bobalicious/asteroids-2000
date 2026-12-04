import { defineConfig } from 'vite';

// Relative asset paths so the build works from any sub-path (e.g. GitHub Pages at /asteroids-2000/).
export default defineConfig({
  base: './',
});

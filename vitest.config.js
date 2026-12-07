import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '/scripts': fileURLToPath(new URL('./src/scripts', import.meta.url))
    }
  },
  test: {
    environment: 'jsdom'
  }
});

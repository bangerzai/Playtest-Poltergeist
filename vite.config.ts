import { defineConfig } from 'vitest/config';
import { computeBuildId } from './build-id.mjs';

export default defineConfig({
  base: './',
  define: {
    __BUILD_ID__: JSON.stringify(computeBuildId()),
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
  },
});

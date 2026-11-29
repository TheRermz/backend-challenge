import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/concurrency/**/*.test.ts'],
    testTimeout: 60000,
    hookTimeout: 30000,
    pool: 'forks',
    reporters: ['verbose'],
  },
});

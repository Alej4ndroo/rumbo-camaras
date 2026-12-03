import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['services/**/tests/**/*.test.ts', 'packages/**/tests/**/*.test.ts', 'apps/web/tests/**/*.test.ts'],
    environment: 'node',
  },
});

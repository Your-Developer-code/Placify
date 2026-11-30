import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    testTimeout: 30000,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: [
        'src/contracts/**/*.ts',
        'src/server/errors.ts',
        'src/components/primitives/**/*.tsx',
        'src/components/composites/DataDisplay.tsx',
        'src/components/composites/Overlays.tsx',
        'src/components/composites/DomainComposites.tsx',
        'src/components/composites/ErrorBoundary.tsx',
      ],
      thresholds: {
        lines: 80,
        functions: 75,
        branches: 70,
        statements: 80,
      },
    },
  },
});

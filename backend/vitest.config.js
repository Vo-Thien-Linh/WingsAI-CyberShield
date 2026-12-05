import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { coverageExclude, coverageInclude, coverageThresholds } from './vitest.coverage-scope.js';

export default defineConfig({
  resolve: {
    alias: {
      'node:test': fileURLToPath(new URL('./vitest-node-test-shim.js', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    coverage: {
      provider: 'v8',
      allowExternal: true,
      reporter: ['text', 'html', 'json-summary'],
      include: coverageInclude,
      exclude: coverageExclude,
      thresholds: coverageThresholds,
    },
  },
});

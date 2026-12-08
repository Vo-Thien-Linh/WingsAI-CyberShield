import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';
import { coverageExclude, coverageInclude, coverageThresholds } from './vitest.coverage-scope.js';
import { integrationTests } from './vitest.integration.config.js';

export default defineConfig({
  resolve: {
    alias: {
      'node:test': fileURLToPath(new URL('./vitest-node-test-shim.js', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    exclude: [...configDefaults.exclude, ...integrationTests],
    coverage: {
      provider: 'v8',
      allowExternal: true,
      reporter: ['text', 'html', 'json-summary', 'json'],
      include: coverageInclude,
      exclude: coverageExclude,
      thresholds: coverageThresholds,
    },
  },
});

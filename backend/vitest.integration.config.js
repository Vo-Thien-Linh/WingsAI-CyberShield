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
    globalSetup: ['./tests/helpers/globalSetup.js'],
    // The integration coverage gate runs the complete Node test suite so its
    // thresholds measure the same production surface as the unit coverage gate.
    // Integration files still run against the disposable PostgreSQL database
    // initialized by globalSetup.
    include: ['tests/**/*.test.js'],
    fileParallelism: false,
    sequence: {
      concurrent: false,
    },
    testTimeout: 30000,
    hookTimeout: 30000,
    coverage: {
      provider: 'v8',
      allowExternal: true,
      reporter: ['text', 'html', 'json-summary'],
      reportsDirectory: 'coverage-integration',
      include: coverageInclude,
      exclude: coverageExclude,
      thresholds: coverageThresholds,
    },
  },
});

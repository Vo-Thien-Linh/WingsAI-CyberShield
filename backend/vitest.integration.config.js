import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { coverageExclude, coverageInclude, coverageThresholds } from './vitest.coverage-scope.js';

export const integrationTests = [
  'tests/**/*.integration.test.js',
  'tests/real-db*.test.js',
  'tests/trust-penalty-integration.test.js',
];

export default defineConfig({
  resolve: {
    alias: {
      'node:test': fileURLToPath(new URL('./vitest-node-test-shim.js', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    globalSetup: ['./tests/helpers/globalSetup.js'],
    // Measure integration coverage independently: unit tests must not supply
    // coverage for code the PostgreSQL integration suite has never exercised.
    include: integrationTests,
    fileParallelism: false,
    sequence: {
      concurrent: false,
    },
    testTimeout: 30000,
    hookTimeout: 30000,
    coverage: {
      provider: 'v8',
      allowExternal: true,
      reporter: ['text', 'html', 'json-summary', 'json'],
      reportsDirectory: 'coverage-integration',
      include: coverageInclude,
      exclude: coverageExclude,
      thresholds: coverageThresholds,
    },
  },
});

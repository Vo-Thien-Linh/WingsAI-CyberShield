import { defineConfig } from 'vitest/config';
import integrationConfig from './vitest.integration.config.js';

// Optional regression report. This combined result is explicitly separate
// from the independent unit and PostgreSQL integration coverage gates.
export default defineConfig({
  ...integrationConfig,
  test: {
    ...integrationConfig.test,
    include: ['tests/**/*.test.js'],
    coverage: {
      ...integrationConfig.test.coverage,
      reportsDirectory: 'coverage-combined',
    },
  },
});

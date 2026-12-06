export const coverageInclude = [
  'src/controllers/**/*.js',
  'src/middleware/**/*.js',
  'src/routes/**/*.js',
  'src/services/**/*.js',
  'src/repositories/**/*.js',
  'src/utils/**/*.js',
  '../services/*/src/controllers/**/*.js',
  '../services/*/src/routes/**/*.js',
  '../services/*/src/repositories/**/*.js',
];

export const coverageExclude = [
  'tests/**',
  'migrations/**',
  'scripts/**',
  '**/*.config.js',
  // External long-running PG LISTEN/NOTIFY reconnect daemon (documented in docs/testing/coverage-exclusions.md)
  'src/services/postgresRealtimeBridge.js',
  // Empty future Kafka/AI no-op hook placeholder (documented in docs/testing/coverage-exclusions.md)
  'src/services/moderationHook.js',
];

export const coverageThresholds = {
  lines: 90,
  statements: 90,
  functions: 90,
  branches: 75,
};

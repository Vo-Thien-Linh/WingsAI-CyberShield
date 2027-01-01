export const coverageInclude = [
  'src/**/*.js',
  'server.js',
  '../services/*/server.js',
  '../services/*/src/**/*.js',
  '../gateway/server.js',
  '../gateway/src/**/*.js',
  '../shared/**/*.js',
];

export const coverageExclude = [
  'tests/**',
  'migrations/**',
  'scripts/**',
  'src/scripts/**',
  '**/*.config.js',
];

export const coverageThresholds = {};

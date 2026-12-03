import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { requireIntegrationTestDatabase } from '../tests/integrationDatabaseGuard.js';

try {
  requireIntegrationTestDatabase();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const backendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const result = spawnSync(
  process.execPath,
  ['--test', 'tests/http-postgres-chain.integration.test.js'],
  {
    cwd: backendDirectory,
    env: { ...process.env, NODE_ENV: 'test' },
    stdio: 'inherit',
  },
);

if (result.error) {
  console.error('Could not start the HTTP/PostgreSQL integration test:', result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);

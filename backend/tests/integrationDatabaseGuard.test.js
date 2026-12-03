import test from 'node:test';
import assert from 'node:assert/strict';
import { requireIntegrationTestDatabase } from './integrationDatabaseGuard.js';

test('integration database guard rejects missing and non-test databases', () => {
  assert.throws(() => requireIntegrationTestDatabase({}), /INTEGRATION_TEST_DATABASE_URL/);
  assert.throws(
    () => requireIntegrationTestDatabase({ INTEGRATION_TEST_DATABASE_URL: 'mysql://localhost/wings_test' }),
    /must use PostgreSQL/,
  );
  assert.throws(
    () => requireIntegrationTestDatabase({ INTEGRATION_TEST_DATABASE_URL: 'postgresql://localhost/wings_dev' }),
    /dedicated test database/,
  );
});

test('integration database guard allows a local test database and requires opt-in for remote hosts', () => {
  const localUrl = 'postgresql://postgres:secret@localhost:5432/wings_integration_test';
  assert.equal(
    requireIntegrationTestDatabase({ INTEGRATION_TEST_DATABASE_URL: localUrl }),
    localUrl,
  );

  const remoteEnv = { INTEGRATION_TEST_DATABASE_URL: 'postgresql://postgres:secret@db.example.com/wings_test' };
  assert.throws(() => requireIntegrationTestDatabase(remoteEnv), /ALLOW_REMOTE_INTEGRATION_TEST_DB/);
  assert.equal(
    requireIntegrationTestDatabase({ ...remoteEnv, ALLOW_REMOTE_INTEGRATION_TEST_DB: '1' }),
    remoteEnv.INTEGRATION_TEST_DATABASE_URL,
  );
});

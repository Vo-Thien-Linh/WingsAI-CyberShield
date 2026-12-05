const testDatabaseNamePattern = /(?:^|[_-])test(?:[_-]|$)/i;
const forbiddenDatabaseNamePattern = /(?:^|[_-])(?:prod|production|live)(?:[_-]|$)/i;

function isLocalOrPrivateHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return host === 'localhost'
    || host === '::1'
    || host.startsWith('127.')
    || host.endsWith('.local')
    || host.endsWith('.internal')
    || !host.includes('.')
    || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
}

export function requireIntegrationTestDatabase(env = process.env) {
  const connectionString = env.INTEGRATION_TEST_DATABASE_URL;
  if (!connectionString) {
    throw new Error('Set INTEGRATION_TEST_DATABASE_URL to a dedicated PostgreSQL test database.');
  }

  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('INTEGRATION_TEST_DATABASE_URL must be a valid PostgreSQL URL.');
  }

  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('INTEGRATION_TEST_DATABASE_URL must use PostgreSQL.');
  }

  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!testDatabaseNamePattern.test(databaseName) || forbiddenDatabaseNamePattern.test(databaseName)) {
    throw new Error('Refusing to run: the database name must identify a dedicated test database (for example, wings_test).');
  }

  if (!isLocalOrPrivateHost(url.hostname) && env.ALLOW_REMOTE_INTEGRATION_TEST_DB !== '1') {
    throw new Error('Refusing a remote database unless ALLOW_REMOTE_INTEGRATION_TEST_DB=1 is explicitly set.');
  }

  return connectionString;
}

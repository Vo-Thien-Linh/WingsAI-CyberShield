import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envTestPath = resolve(__dirname, '../../.env.test');

const ALLOWED_LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

/**
 * Strictly validates that a PostgreSQL URL points ONLY to a local *_test database.
 * Prevents accidental writes or TRUNCATE against AWS/production/dev databases.
 */
export function assertSafeTestDatabaseUrl(connectionString) {
  if (!connectionString || typeof connectionString !== 'string') {
    throw new Error(
      'TEST_DATABASE_URL chưa được cấu hình. Hãy thiết lập TEST_DATABASE_URL trong backend/.env.test (phải là localhost/127.0.0.1 và tên DB kết thúc bằng _test).'
    );
  }

  let parsed;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new Error(`TEST_DATABASE_URL không hợp lệ: "${connectionString}"`);
  }

  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error(`TEST_DATABASE_URL phải dùng giao thức PostgreSQL (nhận: ${parsed.protocol})`);
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!ALLOWED_LOCAL_HOSTS.has(host)) {
    throw new Error(
      `TỪ CHỐI CHẠY TEST: hostname "${host}" KHÔNG phải localhost/127.0.0.1. Cấm kết nối DB từ xa (AWS/production) khi chạy integration test.`
    );
  }

  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!dbName || !dbName.toLowerCase().endsWith('_test')) {
    throw new Error(
      `TỪ CHỐI CHẠY TEST: tên database "${dbName}" PHẢI kết thúc bằng "_test" (ví dụ: wings_integration_test).`
    );
  }

  return connectionString;
}

/**
 * Loads backend/.env.test and binds process.env.DATABASE_URL exclusively to TEST_DATABASE_URL.
 */
export function loadTestEnv() {
  // Load .env.test with override: true so production/dev backend/.env can NEVER leak into integration tests
  const parsed = dotenv.config({ path: envTestPath, override: false });
  const testUrl =
    process.env.TEST_DATABASE_URL ||
    process.env.INTEGRATION_TEST_DATABASE_URL ||
    parsed.parsed?.TEST_DATABASE_URL ||
    '';

  const safeUrl = assertSafeTestDatabaseUrl(testUrl);

  process.env.TEST_DATABASE_URL = safeUrl;
  process.env.INTEGRATION_TEST_DATABASE_URL = safeUrl;
  process.env.DATABASE_URL = safeUrl;
  process.env.NODE_ENV = process.env.NODE_ENV || 'test';
  process.env.JWT_SECRET_KEY =
    process.env.JWT_SECRET_KEY ||
    parsed.parsed?.JWT_SECRET_KEY ||
    'wings-integration-test-jwt-secret-key-at-least-32-chars-2026';
  process.env.JWT_SECRET = process.env.JWT_SECRET || process.env.JWT_SECRET_KEY;
  process.env.CLOUDINARY_API_SECRET =
    process.env.CLOUDINARY_API_SECRET ||
    parsed.parsed?.CLOUDINARY_CLEANUP_SECRET ||
    'wings-integration-test-cloudinary-cleanup-secret-32chars';

  return safeUrl;
}

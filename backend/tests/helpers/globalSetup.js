import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pkg from 'pg';
import { assertSafeTestDatabaseUrl, loadTestEnv } from './testEnv.js';

const { Pool } = pkg;
const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '../../..');

/**
 * Vitest globalSetup for real PostgreSQL integration tests.
 * Verifies TEST_DATABASE_URL safety (localhost + *_test), resets schema cleanly,
 * and applies canonical database/schema.sql + database/migrations/*.sql.
 */
export default async function setup() {
  const testUrl = assertSafeTestDatabaseUrl(loadTestEnv());

  const pool = new Pool({
    connectionString: testUrl,
    ssl: false,
    connectionTimeoutMillis: 5000,
  });

  try {
    await pool.query('SELECT 1');

    // Recreate public schema cleanly in the verified local *_test database
    await pool.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');

    // 1. Canonical project schema
    const schemaSql = await readFile(resolve(projectRoot, 'database/schema.sql'), 'utf8');
    await pool.query(schemaSql);

    // 2. All project migrations in deterministic sorted order
    const migrationsDir = resolve(projectRoot, 'database/migrations');
    const migrationFiles = (await readdir(migrationsDir))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    for (const file of migrationFiles) {
      if (file === '010_moderation_content_read_model.sql') {
        // Canonical schema.sql already defines the newer view with additional columns
        continue;
      }
      const sql = await readFile(join(migrationsDir, file), 'utf8');
      await pool.query(sql);
    }

    // 3. Verify critical tables exist
    const verify = await pool.query(`
      SELECT
        to_regclass('public.users') AS users,
        to_regclass('public.posts') AS posts,
        to_regclass('public.community_groups') AS community_groups,
        to_regclass('public.stories') AS stories,
        to_regclass('public.notifications') AS notifications,
        to_regclass('public.reports') AS reports,
        to_regclass('public.appeals') AS appeals
    `);
    const row = verify.rows[0];
    for (const [key, val] of Object.entries(row)) {
      if (!val) {
        throw new Error(`Thiếu bảng bắt buộc "${key}" sau khi chạy schema & migrations.`);
      }
    }
  } finally {
    await pool.end();
  }
}

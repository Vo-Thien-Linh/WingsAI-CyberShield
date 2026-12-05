import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireIntegrationTestDatabase } from '../tests/integrationDatabaseGuard.js';

let connectionString;
try {
  connectionString = requireIntegrationTestDatabase();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

process.env.DATABASE_URL = connectionString;
process.env.NODE_ENV = 'test';

const { default: pool } = await import('../src/config/db.js');
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

let setupStage = 'checking that the database is empty';
try {
  const existingTables = await pool.query(
    `SELECT COUNT(*)::int AS count
     FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
  );
  if (existingTables.rows[0].count !== 0) {
    throw new Error('Refusing to initialize a non-empty database; use a disposable empty integration-test database.');
  }

  setupStage = 'applying the canonical schema';
  const schema = await readFile(resolve(projectRoot, 'database/schema.sql'), 'utf8');
  await pool.query(schema);

  setupStage = 'applying the seed data';
  const seed = await readFile(resolve(projectRoot, 'database/seed.sql'), 'utf8');
  await pool.query(seed);

  setupStage = 'reading database migrations';
  const migrationsDirectory = resolve(projectRoot, 'database/migrations');
  const migrationFiles = (await readdir(migrationsDirectory))
    .filter((file) => file.endsWith('.sql'))
    .sort();
  for (const file of migrationFiles) {
    if (file === '010_moderation_content_read_model.sql') {
      // The canonical schema already has a newer view; this older migration would remove its columns.
      continue;
    }
    setupStage = `applying migration ${file}`;
    await pool.query(await readFile(join(migrationsDirectory, file), 'utf8'));
  }

  setupStage = 'synchronizing serial columns';
  const serialColumns = await pool.query(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND column_default LIKE 'nextval(%'`,
  );
  for (const { table_name: tableName, column_name: columnName } of serialColumns.rows) {
    const quotedTable = `"${tableName.replaceAll('"', '""')}"`;
    const quotedColumn = `"${columnName.replaceAll('"', '""')}"`;
    await pool.query(
      `SELECT setval(
         pg_get_serial_sequence($1, $2),
         COALESCE(MAX(${quotedColumn}), 1),
         MAX(${quotedColumn}) IS NOT NULL
       ) FROM public.${quotedTable}`,
      [`public.${tableName}`, columnName],
    );
  }

  setupStage = 'verifying required schema objects';
  const requiredObjects = await pool.query(
    `SELECT
       to_regclass('public.users') AS users,
       to_regclass('public.community_groups') AS groups,
       to_regclass('public.community_group_members') AS memberships,
       EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'community_groups'
           AND column_name = 'post_approval_mode'
       ) AS group_mode_column`,
  );
  const schemaState = requiredObjects.rows[0];
  if (!schemaState.users || !schemaState.groups || !schemaState.memberships || !schemaState.group_mode_column) {
    throw new Error('The project schema is missing tables or columns required by the integration tests.');
  }

  console.log(`Initialized disposable integration database from schema, seed, and ${migrationFiles.length - 1} migrations.`);
} catch (error) {
  const message = error?.message || (typeof error === 'string' ? error : error?.code || String(error));
  console.error(`Integration-test database setup failed while ${setupStage}:`, message);
  for (const field of ['code', 'detail', 'hint', 'position', 'file', 'routine']) {
    if (error?.[field]) console.error(`${field}: ${error[field]}`);
  }
  process.exitCode = 1;
} finally {
  await pool.end();
}

import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const STAGING_DB_URL =
  process.env.STAGING_DATABASE_URL ||
  '';

if (!STAGING_DB_URL) {
  console.error('STAGING_DATABASE_URL is required; refusing to initialize a staging database without explicit credentials.');
  process.exit(1);
}

const parsed = new URL(STAGING_DB_URL);
const host = parsed.hostname.toLowerCase();
const dbName = parsed.pathname.replace(/^\//, '');
if (!['localhost', '127.0.0.1', '::1'].includes(host) || !dbName.endsWith('_staging')) {
  console.error(
    `Refusing to initialize Staging DB: host=${host}, db=${dbName}. Must be localhost/*_staging.`,
  );
  process.exit(1);
}

process.env.DATABASE_URL = STAGING_DB_URL;
const shouldReset = process.argv.includes('--reset');

const { default: pool } = await import('../src/config/db.js');
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

let setupStage = 'checking staging database state';
try {
  if (shouldReset) {
    setupStage = 'resetting staging schema';
    await pool.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  } else {
    const existingTables = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    if (existingTables.rows[0].count > 0) {
      console.log('Staging database already initialized (use --reset to wipe and re-seed).');
      await pool.end();
      process.exit(0);
    }
  }

  setupStage = 'applying canonical schema';
  await pool.query(await readFile(resolve(projectRoot, 'database/schema.sql'), 'utf8'));

  setupStage = 'applying seed data';
  await pool.query(await readFile(resolve(projectRoot, 'database/seed.sql'), 'utf8'));

  setupStage = 'reading migrations';
  const migrationsDirectory = resolve(projectRoot, 'database/migrations');
  const migrationFiles = (await readdir(migrationsDirectory))
    .filter((file) => file.endsWith('.sql'))
    .sort();
  for (const file of migrationFiles) {
    if (file === '010_moderation_content_read_model.sql') continue;
    setupStage = `applying migration ${file}`;
    await pool.query(await readFile(join(migrationsDirectory, file), 'utf8'));
  }

  setupStage = 'synchronizing serial sequences';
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

  console.log(`Initialized Staging database (${dbName}) with schema, seed, and ${migrationFiles.length - 1} migrations.`);
} catch (error) {
  console.error(`Staging database setup failed while ${setupStage}:`, error?.message || error);
  process.exitCode = 1;
} finally {
  await pool.end();
}

import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
import { requireExplicitDatabaseTarget } from './databaseTargetGuard.mjs';
import {
  MigrationHistoryError,
  loadMigrationFiles,
  runPendingMigrations
} from './migrationHistory.mjs';

requireExplicitDatabaseTarget();
if (!process.env.DATABASE_URL?.trim()) {
  throw new Error('DATABASE_URL is required.');
}

const commandArguments = process.argv.slice(2);
if (commandArguments.some(argument => !argument.startsWith('--only=')) || commandArguments.length > 1) {
  throw new Error('Only the optional --only=<version> argument is supported.');
}
const onlyArgument = commandArguments[0];
const onlyVersion = onlyArgument?.slice('--only='.length);
if (onlyArgument && !/^\d+$/.test(onlyVersion)) {
  throw new Error('--only must specify a numeric migration version.');
}

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const migrations = await loadMigrationFiles(join(scriptDirectory, '../database/migrations'));
const pool = new pg.Pool({
  ...createPostgresConnectionConfig(process.env.DATABASE_URL.trim()),
  options: '-c search_path=nexora_super_admin,public'
});
let client;

try {
  client = await pool.connect();
  const result = await runPendingMigrations(client, migrations, { onlyVersion });
  for (const migration of result.applied) {
    console.log(`Applied ${migration.filename}`);
  }
  if (!result.applied.length) console.log('No pending migrations.');
} catch (error) {
  if (error instanceof MigrationHistoryError) {
    console.error(error.message);
  } else {
    console.error('Migration execution failed.', { code: error?.code });
  }
  process.exitCode = 1;
} finally {
  client?.release();
  await pool.end();
}

import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
import { requireExplicitDatabaseTarget } from './databaseTargetGuard.mjs';
import { runRegisteredMigration } from './runRegisteredMigration.mjs';

requireExplicitDatabaseTarget();
if (!runRegisteredMigration('012', import.meta.url)) process.exit(process.exitCode || 1);

const pool = new pg.Pool({
  ...createPostgresConnectionConfig(process.env.DATABASE_URL),
  options: '-c search_path=nexora_super_admin,public'
});

try {
  const result = await pool.query(`
    SELECT status, COUNT(*)::int AS count
    FROM public.companies
    GROUP BY status
    ORDER BY status
  `);
  console.log(JSON.stringify(result.rows, null, 2));
} finally {
  await pool.end();
}

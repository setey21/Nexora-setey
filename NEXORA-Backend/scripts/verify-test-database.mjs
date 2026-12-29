import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
import {
  validateConfiguration,
  validateTestDatabaseIdentity,
  validateTestRuntimeRole
} from './verify-test-target-lib.mjs';

const config = validateConfiguration(process.env);
const pool = new pg.Pool({
  ...createPostgresConnectionConfig(config.testUrl),
  connectionTimeoutMillis: 15000
});

try {
  const result = await pool.query(`
    SELECT current_database() AS database_name,
           current_setting('neon.project_id', true) AS project_id,
           current_setting('neon.branch_id', true) AS branch_id,
           (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS is_superuser,
           (SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user) AS bypass_rls
  `);
  const identity = result.rows[0];
  validateTestDatabaseIdentity(identity, config);
  validateTestRuntimeRole(identity);

  console.log(JSON.stringify({
    status: 'PASS',
    testDatabase: 'verified',
    testRole: 'non-superuser-and-no-bypassrls',
    neonProject: 'verified',
    testBranch: 'verified',
    ssl: 'verify-full'
  }));
} finally {
  await pool.end();
}

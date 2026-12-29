import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
import {
  validateConfiguration,
  validateIdentities,
  validateTestRuntimeRole
} from './verify-test-target-lib.mjs';

const config = validateConfiguration(process.env);

async function inspect(connectionString) {
  const pool = new pg.Pool({
    ...createPostgresConnectionConfig(connectionString),
    connectionTimeoutMillis: 30000
  });
  try {
    const result = await pool.query(`
      SELECT current_database() AS database_name,
             current_user,
             (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS is_superuser,
             (SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user) AS bypass_rls,
             current_setting('neon.project_id', true) AS project_id,
             current_setting('neon.branch_id', true) AS branch_id,
             current_setting('neon.endpoint_id', true) AS endpoint_id
    `);
    return result.rows[0];
  } finally {
    await pool.end();
  }
}

const [test, testAdmin] = await Promise.all([
  inspect(config.testUrl),
  inspect(config.testAdminUrl)
]);

validateIdentities({
  test,
  testAdmin,
  expectedBranch: config.expectedBranch,
  expectedProductionBranch: config.expectedProductionBranch,
  expectedProject: config.expectedProject
});
validateTestRuntimeRole(test);

console.log(JSON.stringify({
  status: 'PASS',
  testDatabase: 'verified',
  testAdminDatabase: 'verified',
  testRole: 'verified',
  neonProject: 'verified',
  testBranch: 'verified',
  productionBranchRejected: 'verified',
  ssl: 'verify-full'
}));

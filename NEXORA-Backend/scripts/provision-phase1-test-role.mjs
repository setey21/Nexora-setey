import 'dotenv/config';
import crypto from 'node:crypto';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const productionUrl = process.env.DATABASE_URL?.trim();
const adminUrl = process.env.TEST_DATABASE_ADMIN_URL?.trim();
if (!productionUrl || !adminUrl) {
  throw new Error('DATABASE_URL and TEST_DATABASE_ADMIN_URL are required.');
}

const production = new URL(productionUrl);
const test = new URL(adminUrl);

if (production.hostname === test.hostname
  && (production.port || '5432') === (test.port || '5432')
  && production.pathname === test.pathname) {
  throw new Error('The test database resolves to the production database.');
}

const roleName = 'nexora_phase1_test';
const password = crypto.randomBytes(32).toString('base64url');
const quoteIdentifier = value => `"${value.replaceAll('"', '""')}"`;
const quoteLiteral = value => `'${value.replaceAll("'", "''")}'`;

const pool = new pg.Pool({
  ...createPostgresConnectionConfig(test.toString()),
  connectionTimeoutMillis: 10000
});

try {
  const identity = await pool.query(`
    SELECT current_database() AS database_name,
           (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS is_superuser,
           (SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user) AS bypass_rls,
           current_setting('neon.branch_id', true) AS branch_id
  `);
  if (identity.rows[0].is_superuser) {
    throw new Error('The test administration role is a superuser.');
  }

  const role = await pool.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [roleName]);
  if (role.rowCount) {
    await pool.query(`ALTER ROLE ${quoteIdentifier(roleName)} PASSWORD ${quoteLiteral(password)} NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS LOGIN`);
  } else {
    await pool.query(`CREATE ROLE ${quoteIdentifier(roleName)} NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS LOGIN PASSWORD ${quoteLiteral(password)}`);
  }

  const expectedBranch = process.env.TEST_NEON_BRANCH_ID?.trim();
  if (!expectedBranch || identity.rows[0].branch_id !== expectedBranch) {
    throw new Error('The test administration connection did not resolve to TEST_NEON_BRANCH_ID.');
  }

  const databaseName = identity.rows[0].database_name;
  await pool.query(`GRANT CONNECT, TEMPORARY ON DATABASE ${quoteIdentifier(databaseName)} TO ${quoteIdentifier(roleName)}`);
  await pool.query(`GRANT USAGE ON SCHEMA public, nexora_super_admin TO ${quoteIdentifier(roleName)}`);
  await pool.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public, nexora_super_admin TO ${quoteIdentifier(roleName)}`);
  await pool.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public, nexora_super_admin TO ${quoteIdentifier(roleName)}`);

  console.log('Dedicated Phase 1 test role provisioned. Configure TEST_DATABASE_URL separately; credentials were not written to .env.');
} finally {
  await pool.end();
}

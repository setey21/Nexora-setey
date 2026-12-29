import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
import {
  validateConfiguration,
  validateIdentities,
  validateTestRuntimeRole
} from './verify-test-target-lib.mjs';
import { loadMigrationFiles, runPendingMigrations } from './migrationHistory.mjs';
import {
  TEST_SCHEMA_BASELINE_TABLE,
  TEST_SCHEMA_BASELINE_VERSION,
  collectSchemaManifest,
  fingerprintJson,
  migrationCatalogManifest,
  observedBaselineMatches
} from './schemaBaseline.mjs';

const config = validateConfiguration(process.env);
const runtimePool = new pg.Pool({
  ...createPostgresConnectionConfig(config.testUrl),
  connectionTimeoutMillis: 15000
});
const adminPool = new pg.Pool({
  ...createPostgresConnectionConfig(config.testAdminUrl),
  connectionTimeoutMillis: 15000
});

async function inspectIdentity(databasePool) {
  const result = await databasePool.query(`
    SELECT current_database() AS database_name,
           current_user,
           (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS is_superuser,
           (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypass_rls,
           current_setting('neon.project_id', true) AS project_id,
           current_setting('neon.branch_id', true) AS branch_id
  `);
  return result.rows[0];
}

async function validateObservedBaseline(client, { ledgerPresent, migrations }) {
  const [runtimeIdentity, adminIdentity] = await Promise.all([
    inspectIdentity(runtimePool),
    inspectIdentity(client)
  ]);
  validateIdentities({
    test: runtimeIdentity,
    testAdmin: adminIdentity,
    expectedBranch: config.expectedBranch,
    expectedProductionBranch: config.expectedProductionBranch,
    expectedProject: config.expectedProject
  });
  validateTestRuntimeRole(runtimeIdentity);
  await client.query('SET search_path = nexora_super_admin, public');

  const tableResult = await client.query(
    'SELECT to_regclass($1) AS baseline_table',
    [TEST_SCHEMA_BASELINE_TABLE]
  );
  if (!tableResult.rows[0]?.baseline_table) {
    throw new Error('Observed test-schema baseline is missing; migration execution is refused.');
  }
  const baselineResult = await client.query(`
    SELECT baseline_id, baseline_kind, baseline_version, database_name,
           neon_project_id, neon_branch_id, schema_fingerprint,
           schema_manifest, catalog_fingerprint, catalog_manifest
    FROM ${TEST_SCHEMA_BASELINE_TABLE}
  `);
  const catalog = migrationCatalogManifest(migrations);
  if (baselineResult.rowCount !== 1
    || !observedBaselineMatches(baselineResult.rows[0], {
      identity: adminIdentity,
      catalog,
      requireUnchangedSchema: false
    })) {
    throw new Error('Observed test-schema baseline does not match this target or migration catalog.');
  }

  if (!ledgerPresent) {
    const liveManifest = await collectSchemaManifest(client);
    if (!observedBaselineMatches(baselineResult.rows[0], {
      identity: adminIdentity,
      catalog,
      schemaManifest: liveManifest,
      requireUnchangedSchema: true
    })) {
      throw new Error('Test schema changed after its observed baseline; migration execution is refused.');
    }

    const employeeForeignKey = liveManifest.constraints.find(constraint => (
      constraint.schema === 'public'
      && constraint.relation === 'company_memberships'
      && constraint.name === 'memberships_employee_company_fk'
    ));
    const isExpectedPreMigrationForeignKey = employeeForeignKey?.validated === true
      && employeeForeignKey.columns?.join(',') === 'employee_id,company_id'
      && employeeForeignKey.referenced_schema === 'public'
      && employeeForeignKey.referenced_relation === 'erp_parties'
      && employeeForeignKey.referenced_columns?.join(',') === 'id,company_id'
      && /ON DELETE SET NULL$/i.test(employeeForeignKey.definition || '');
    if (!isExpectedPreMigrationForeignKey) {
      throw new Error('Employee foreign key no longer matches the verified pre-migration schema.');
    }

    const references = await client.query(`
      SELECT COUNT(*) FILTER (
        WHERE membership.employee_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1
            FROM public.erp_parties employee
            WHERE employee.id = membership.employee_id
              AND employee.company_id = membership.company_id
              AND employee.party_type = 'EMPLOYEE'
          )
      )::int AS invalid_employee_links
      FROM public.company_memberships membership
    `);
    if (references.rows[0]?.invalid_employee_links !== 0) {
      throw new Error('Employee membership reference preflight failed; migration execution is refused.');
    }
  }
}

try {
  const [runtimeIdentity, adminIdentity] = await Promise.all([
    inspectIdentity(runtimePool),
    inspectIdentity(adminPool)
  ]);
  validateIdentities({
    test: runtimeIdentity,
    testAdmin: adminIdentity,
    expectedBranch: config.expectedBranch,
    expectedProductionBranch: config.expectedProductionBranch,
    expectedProject: config.expectedProject
  });
  validateTestRuntimeRole(runtimeIdentity);
  if (adminIdentity.is_superuser !== false) {
    throw new Error('The test migration role must not be a superuser.');
  }

  const migrationsDirectory = join(
    dirname(fileURLToPath(import.meta.url)),
    '../database/migrations'
  );
  const migrations = await loadMigrationFiles(migrationsDirectory);
  if (!migrations.some(migration => migration.version === '019'
    && migration.filename === '019_employee_membership_fk_schema.sql')
    || !migrations.some(migration => migration.version === '020'
      && migration.filename === '020_employee_registration_user_rls.sql')) {
    throw new Error('Migration 019 or 020 is missing from the numbered migration catalog.');
  }

  const client = await adminPool.connect();
  try {
    const result = await runPendingMigrations(client, migrations, {
      throughVersion: '020',
      baselineVersion: TEST_SCHEMA_BASELINE_VERSION,
      validateBaseline: validateObservedBaseline
    });
    if (result.applied.length) {
      for (const migration of result.applied) {
        console.log(`PASS: ${migration.filename} applied to the verified Neon test branch.`);
      }
    } else {
      console.log('PASS: migrations through 020 are already recorded on the verified Neon test branch.');
    }
  } finally {
    client.release();
  }
} catch (error) {
  console.error(error.message || 'Test migration failed safely.');
  if (error.code) console.error(`PostgreSQL error code: ${error.code}`);
  process.exitCode = 1;
} finally {
  await Promise.all([runtimePool.end(), adminPool.end()]);
}

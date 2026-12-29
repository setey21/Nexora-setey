import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
import {
  MIGRATION_LOCK_KEY,
  loadMigrationFiles
} from './migrationHistory.mjs';
import {
  TEST_SCHEMA_BASELINE_DDL,
  TEST_SCHEMA_BASELINE_ID,
  TEST_SCHEMA_BASELINE_KIND,
  TEST_SCHEMA_BASELINE_TABLE,
  TEST_SCHEMA_BASELINE_VERSION,
  collectSchemaManifest,
  compareSchemaToMigrationObjects,
  extractMigrationSchemaObjects,
  fingerprintJson,
  migrationCatalogManifest,
  observedBaselineMatches
} from './schemaBaseline.mjs';
import {
  validateConfiguration,
  validateIdentities,
  validateTestRuntimeRole
} from './verify-test-target-lib.mjs';

const mode = process.argv[2] || 'inspect';
if (!['inspect', 'establish'].includes(mode) || process.argv.length > 3) {
  throw new Error('Use only the optional inspect or establish mode.');
}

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

function currentEmployeeForeignKey(manifest) {
  return manifest.constraints.find(constraint => (
    constraint.schema === 'public'
    && constraint.relation === 'company_memberships'
    && constraint.name === 'memberships_employee_company_fk'
  )) || null;
}

function classifyEmployeeForeignKey(constraint) {
  if (!constraint) return 'missing';
  const legacy = constraint.columns?.join(',') === 'employee_id,company_id'
    && constraint.referenced_schema === 'public'
    && constraint.referenced_relation === 'erp_parties'
    && constraint.referenced_columns?.join(',') === 'id,company_id'
    && constraint.definition?.match(/ON DELETE .+$/i)?.[0] === 'ON DELETE SET NULL';
  const target = constraint.columns?.join(',') === 'company_id,employee_id'
    && constraint.referenced_schema === 'public'
    && constraint.referenced_relation === 'erp_parties'
    && constraint.referenced_columns?.join(',') === 'company_id,id'
    && constraint.definition?.match(/ON DELETE .+$/i)?.[0] === 'ON DELETE SET NULL (employee_id)';
  if (target && constraint.validated) return 'target-already-present';
  if (legacy && constraint.validated) return 'matches-migration-015-legacy-definition';
  return 'unexpected-definition';
}

async function readDatabaseState(client, migrations, identity) {
  await client.query('SET LOCAL search_path = nexora_super_admin, public');
  const manifest = await collectSchemaManifest(client);
  const stateResult = await client.query(`
    SELECT to_regclass('public.nexora_migration_history') IS NOT NULL AS ledger_present,
           to_regclass('public.nexora_schema_baselines') IS NOT NULL AS baseline_table_present
  `);
  const state = stateResult.rows[0];
  const baselineResult = state.baseline_table_present
    ? await client.query(`
        SELECT baseline_id, baseline_kind, baseline_version, database_name,
               neon_project_id, neon_branch_id, schema_fingerprint,
               schema_manifest, catalog_fingerprint, catalog_manifest
        FROM public.nexora_schema_baselines
      `)
    : { rows: [] };
  const referenceResult = await client.query(`
    SELECT COUNT(*) FILTER (WHERE membership.employee_id IS NOT NULL)::int AS linked_memberships,
           COUNT(*) FILTER (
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
  const catalog = migrationCatalogManifest(migrations);
  const expected = extractMigrationSchemaObjects(migrations);
  const existingBaselineMatches = !state.baseline_table_present
    || (baselineResult.rowCount === 1 && observedBaselineMatches(baselineResult.rows[0], {
      identity,
      catalog,
      schemaManifest: manifest,
      requireUnchangedSchema: !state.ledger_present
    }));
  return {
    manifest,
    state,
    baselineRows: baselineResult.rows,
    existingBaselineMatches,
    references: referenceResult.rows[0],
    catalog,
    comparison: compareSchemaToMigrationObjects(manifest, expected)
  };
}

function evaluateBaseline({
  state,
  existingBaselineMatches,
  references,
  comparison,
  employeeForeignKey
}) {
  const missingEmployeeObjects = comparison.missing;
  const fkClass = classifyEmployeeForeignKey(employeeForeignKey);
  const ready = !state.ledger_present
    && missingEmployeeObjects.length === 0
    && references.invalid_employee_links === 0
    && existingBaselineMatches
    && fkClass === 'matches-migration-015-legacy-definition';
  return { ready, fkClass };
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
    throw new Error('The test baseline role must not be a superuser.');
  }

  const migrationsDirectory = join(
    dirname(fileURLToPath(import.meta.url)),
    '../database/migrations'
  );
  const migrations = await loadMigrationFiles(migrationsDirectory);
  if (!migrations.some(migration => migration.version === TEST_SCHEMA_BASELINE_VERSION)) {
    throw new Error('The declared test baseline version is absent from the repository migration catalog.');
  }

  const client = await adminPool.connect();
  try {
    if (mode === 'inspect') {
      await client.query('BEGIN READ ONLY');
      let database;
      try {
        database = await readDatabaseState(client, migrations, adminIdentity);
      } finally {
        await client.query('ROLLBACK');
      }
      const employeeForeignKey = currentEmployeeForeignKey(database.manifest);
      const evaluation = evaluateBaseline({ ...database, employeeForeignKey });
      const dataOrPrivilegeMigrations = database.catalog
        .filter(item => {
          const migration = migrations.find(candidate => candidate.version === item.version);
          return /\b(?:INSERT\s+INTO|UPDATE\s+[\w.]+|DELETE\s+FROM|CREATE\s+ROLE|GRANT\s|REVOKE\s|setval\s*\()/i
            .test(migration.sql);
        })
        .map(item => item.version);
      console.log(JSON.stringify({
        status: evaluation.ready ? 'READY_FOR_OBSERVED_BASELINE' : 'BLOCKED',
        target: {
          project: 'verified',
          branch: 'verified',
          productionBranchRejected: true,
          runtimeRole: 'non-superuser-and-no-bypassrls'
        },
        baseline: {
          tablePresent: database.state.baseline_table_present,
          existingRecordMatchesLiveSchema: database.existingBaselineMatches,
          migrationLedgerPresent: database.state.ledger_present,
          anchorVersion: TEST_SCHEMA_BASELINE_VERSION,
          historicalMigrationsClaimedExecuted: false,
          repositoryMigrationsIncluded: database.catalog.length,
          schemaFingerprint: fingerprintJson(database.manifest),
          catalogFingerprint: fingerprintJson(database.catalog)
        },
        schemaComparison: database.comparison,
        employeeForeignKey: {
          classification: evaluation.fkClass,
          referencingColumns: employeeForeignKey?.columns || null,
          referencedSchema: employeeForeignKey?.referenced_schema || null,
          referencedTable: employeeForeignKey?.referenced_relation || null,
          referencedColumns: employeeForeignKey?.referenced_columns || null,
          definition: employeeForeignKey?.definition || null,
          validated: employeeForeignKey?.validated ?? null
        },
        employeeReferencePreflight: database.references,
        historicalDataOrPrivilegeMigrationsNotProvenBySchema: dataOrPrivilegeMigrations,
        additionalRelationsPreserved: database.comparison.additionalRelations
      }));
      if (!evaluation.ready) process.exitCode = 2;
    } else {
      await client.query('BEGIN');
      try {
        await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [MIGRATION_LOCK_KEY]);
        const [lockedRuntimeIdentity, lockedAdminIdentity] = await Promise.all([
          inspectIdentity(runtimePool),
          inspectIdentity(client)
        ]);
        validateIdentities({
          test: lockedRuntimeIdentity,
          testAdmin: lockedAdminIdentity,
          expectedBranch: config.expectedBranch,
          expectedProductionBranch: config.expectedProductionBranch,
          expectedProject: config.expectedProject
        });
        validateTestRuntimeRole(lockedRuntimeIdentity);
        const database = await readDatabaseState(client, migrations, lockedAdminIdentity);
        const employeeForeignKey = currentEmployeeForeignKey(database.manifest);
        const evaluation = evaluateBaseline({ ...database, employeeForeignKey });
        if (!evaluation.ready) {
          throw new Error('Observed schema baseline is not ready; no baseline record was created.');
        }
        const schemaFingerprint = fingerprintJson(database.manifest);
        const catalogFingerprint = fingerprintJson(database.catalog);
        const baselineTable = await client.query(
          `SELECT to_regclass($1) AS relation`,
          [TEST_SCHEMA_BASELINE_TABLE]
        );

        if (baselineTable.rows[0]?.relation) {
          const existing = await client.query(`
            SELECT baseline_id, baseline_kind, baseline_version, database_name,
                   neon_project_id, neon_branch_id, schema_fingerprint,
                   schema_manifest, catalog_fingerprint, catalog_manifest
            FROM ${TEST_SCHEMA_BASELINE_TABLE}
          `);
          if (existing.rowCount !== 1
            || !observedBaselineMatches(existing.rows[0], {
              identity: lockedAdminIdentity,
              catalog: database.catalog,
              schemaManifest: database.manifest,
              requireUnchangedSchema: true
            })) {
            throw new Error('An existing schema baseline is empty, duplicated, or differs from the live test schema; refusing repair.');
          }
          await client.query('COMMIT');
          console.log('PASS: the existing observed test-schema baseline matches; no duplicate baseline was created.');
        } else {
          await client.query(TEST_SCHEMA_BASELINE_DDL);
          await client.query(`
            INSERT INTO ${TEST_SCHEMA_BASELINE_TABLE} (
              baseline_id, baseline_kind, baseline_version, database_name,
              neon_project_id, neon_branch_id, schema_fingerprint,
              schema_manifest, catalog_fingerprint, catalog_manifest, created_by
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10::jsonb,$11)
          `, [
            TEST_SCHEMA_BASELINE_ID,
            TEST_SCHEMA_BASELINE_KIND,
            TEST_SCHEMA_BASELINE_VERSION,
            lockedAdminIdentity.database_name,
            lockedAdminIdentity.project_id,
            lockedAdminIdentity.branch_id,
            schemaFingerprint,
            JSON.stringify(database.manifest),
            catalogFingerprint,
            JSON.stringify(database.catalog),
            lockedAdminIdentity.current_user
          ]);
          await client.query('COMMIT');
          console.log(JSON.stringify({
            status: 'PASS',
            baseline: 'observed-schema-snapshot-not-historical-migration-execution',
            anchorVersion: TEST_SCHEMA_BASELINE_VERSION,
            migrationLedgerCreated: false,
            schemaFingerprint,
            catalogFingerprint
          }));
        }
      } catch (error) {
        await client.query('ROLLBACK').catch(rollbackError => {
          throw new AggregateError(
            [error, rollbackError],
            'Test schema baseline failed and rollback also failed.'
          );
        });
        throw error;
      }
    }
  } finally {
    client.release();
  }
} catch (error) {
  console.error(error.message || 'Test schema baseline operation failed safely.');
  if (error.code) console.error(`PostgreSQL error code: ${error.code}`);
  process.exitCode = 1;
} finally {
  await Promise.all([runtimePool.end(), adminPool.end()]);
}

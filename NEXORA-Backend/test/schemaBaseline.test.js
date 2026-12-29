import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TEST_SCHEMA_BASELINE_ID,
  TEST_SCHEMA_BASELINE_KIND,
  TEST_SCHEMA_BASELINE_VERSION,
  canonicalJson,
  compareSchemaToMigrationObjects,
  extractMigrationSchemaObjects,
  fingerprintJson,
  migrationCatalogManifest,
  observedBaselineMatches
} from '../scripts/schemaBaseline.mjs';

test('schema fingerprints ignore object key order but preserve array order', () => {
  assert.equal(fingerprintJson({ b: 2, a: 1 }), fingerprintJson({ a: 1, b: 2 }));
  assert.notEqual(fingerprintJson({ columns: ['company_id', 'employee_id'] }),
    fingerprintJson({ columns: ['employee_id', 'company_id'] }));
  assert.equal(canonicalJson({ z: 1, a: 2 }), '{"a":2,"z":1}');
});

test('baseline migration catalog includes checksummed migrations only through its anchor', () => {
  const catalog = migrationCatalogManifest([
    { version: '017', filename: '017_ledger.sql', checksum: 'a'.repeat(64) },
    { version: '018', filename: '018_seq.sql', checksum: 'b'.repeat(64) },
    { version: '019', filename: '019_fk.sql', checksum: 'b'.repeat(64) }
  ]);
  assert.deepEqual(catalog, [{
    version: '017',
    filename: '017_ledger.sql',
    checksum: 'a'.repeat(64)
  }]);
});

test('observed baseline verification checks target identity, checksums, and schema freshness', () => {
  const identity = {
    database_name: 'nexora',
    project_id: 'test-project',
    branch_id: 'test-branch'
  };
  const schemaManifest = { relations: [{ schema: 'public', name: 'companies' }] };
  const catalog = [{ version: '017', filename: '017_financial.sql', checksum: 'a'.repeat(64) }];
  const row = {
    baseline_id: TEST_SCHEMA_BASELINE_ID,
    baseline_kind: TEST_SCHEMA_BASELINE_KIND,
    baseline_version: TEST_SCHEMA_BASELINE_VERSION,
    database_name: identity.database_name,
    neon_project_id: identity.project_id,
    neon_branch_id: identity.branch_id,
    schema_fingerprint: fingerprintJson(schemaManifest),
    schema_manifest: schemaManifest,
    catalog_fingerprint: fingerprintJson(catalog),
    catalog_manifest: catalog
  };
  assert.equal(observedBaselineMatches(row, {
    identity,
    catalog,
    schemaManifest,
    requireUnchangedSchema: true
  }), true);
  assert.equal(observedBaselineMatches(row, {
    identity: { ...identity, branch_id: 'production-branch' },
    catalog,
    schemaManifest,
    requireUnchangedSchema: true
  }), false);
  assert.equal(observedBaselineMatches(row, {
    identity,
    catalog,
    schemaManifest: { relations: [] },
    requireUnchangedSchema: true
  }), false);
});

test('migration schema inventory extracts tables, columns, constraints and policies', () => {
  const expected = extractMigrationSchemaObjects([{
    version: '017',
    sql: `
      CREATE TABLE public.example_records (
        id UUID PRIMARY KEY,
        company_id UUID NOT NULL,
        CONSTRAINT example_company_fk FOREIGN KEY (company_id) REFERENCES public.companies(id)
      );
      ALTER TABLE public.example_records ENABLE ROW LEVEL SECURITY;
      CREATE POLICY example_company_access ON public.example_records USING (true);
    `
  }]);
  assert.deepEqual(expected.tables, ['public.example_records']);
  assert.deepEqual(expected.columns, [
    'public.example_records.company_id',
    'public.example_records.id'
  ]);
  assert.deepEqual(expected.constraints, ['public.example_records.example_company_fk']);
  assert.deepEqual(expected.policies, ['public.example_records.example_company_access']);
  assert.deepEqual(expected.rlsTables, ['public.example_records']);
});

test('schema comparison reports missing and additional objects without rewriting the snapshot', () => {
  const comparison = compareSchemaToMigrationObjects({
    schemas: [],
    relations: [{ schema: 'public', name: 'extra_records', kind: 'r', rls_enabled: false, rls_forced: false }],
    columns: [{ schema: 'public', relation: 'extra_records', name: 'id' }],
    constraints: [],
    indexes: [],
    sequences: [],
    policies: [],
    routines: [],
    types: [],
    roleAttributes: []
  }, {
    tables: ['public.expected_records'],
    columns: ['public.expected_records.id'],
    constraints: [],
    indexes: [],
    sequences: [],
    policies: [],
    rlsTables: []
  });
  assert.deepEqual(comparison.missing, [{
    name: 'tables',
    missing: ['public.expected_records']
  }, {
    name: 'columns',
    missing: ['public.expected_records.id']
  }]);
  assert.deepEqual(comparison.additionalRelations, ['public.extra_records']);
  assert.deepEqual(comparison.additionalObjects.columns, ['public.extra_records.id']);
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const migrationPath = fileURLToPath(
  new URL('../database/migrations/PHASE_1_3_TEST_ONLY_ERP_RLS.sql', import.meta.url)
);
const migration = await readFile(migrationPath, 'utf8');

test('test-only ERP RLS migration checks existing policy before dropping it', () => {
  assert.match(migration, /FROM pg_policies p[\s\S]*p\.policyname='tenant_erp_direct'/);
  assert.doesNotMatch(migration, /DROP POLICY IF EXISTS tenant_erp_direct/);
  assert.match(migration, /CREATE POLICY tenant_erp_direct ON public\.%I/);
});

test('test-only ERP RLS migration guards the companies policy drop', () => {
  assert.match(migration, /tablename='companies'[\s\S]*policyname='companies_self_tenant'[\s\S]*DROP POLICY companies_self_tenant ON public\.companies/);
  assert.doesNotMatch(migration, /DROP POLICY IF EXISTS companies_self_tenant/);
});

test('ERP RLS script remains explicitly labeled for test branch use only', () => {
  assert.match(migration, /TEST BRANCH ONLY/);
});

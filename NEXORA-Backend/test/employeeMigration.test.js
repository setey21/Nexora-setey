import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadMigrationFiles } from '../scripts/migrationHistory.mjs';

const migrationPath = fileURLToPath(
  new URL('../database/migrations/019_employee_membership_fk_schema.sql', import.meta.url)
);
const migrationSql = await readFile(migrationPath, 'utf8');
const registrationPolicyPath = fileURLToPath(
  new URL('../database/migrations/020_employee_registration_user_rls.sql', import.meta.url)
);
const registrationPolicySql = await readFile(registrationPolicyPath, 'utf8');

test('employee membership migration targets the company-scoped public employee key', () => {
  assert.match(
    migrationSql,
    /FOREIGN KEY\s*\(\s*company_id\s*,\s*employee_id\s*\)\s*REFERENCES\s+public\.erp_parties\s*\(\s*company_id\s*,\s*id\s*\)/i
  );
});

test('employee deletion nulls only the employee reference and preserves company ownership', () => {
  assert.match(migrationSql, /ON DELETE SET NULL\s*\(\s*employee_id\s*\)/i);
  assert.doesNotMatch(migrationSql, /ON DELETE SET NULL\s*;/i);
  assert.match(migrationSql, /employee_reference_nullable IS DISTINCT FROM TRUE/i);
});

test('employee migration refuses existing links that do not match a public employee in the same company', () => {
  assert.match(migrationSql, /membership\.employee_id IS NOT NULL/i);
  assert.match(migrationSql, /employee\.company_id\s*=\s*membership\.company_id/i);
  assert.match(migrationSql, /employee\.party_type\s*=\s*'EMPLOYEE'/i);
  assert.match(migrationSql, /RAISE EXCEPTION/i);
});

test('employee migration only skips an exact, validated FK and performs no record DML', () => {
  assert.match(migrationSql, /current_constraint\.conkey\s*=\s*expected_membership_columns/i);
  assert.match(migrationSql, /current_constraint\.confkey\s*=\s*expected_party_columns/i);
  assert.match(migrationSql, /current_constraint\.confdeltype\s*=\s*'n'/i);
  assert.match(migrationSql, /current_constraint\.convalidated/i);
  assert.doesNotMatch(migrationSql, /\b(?:INSERT|UPDATE|DELETE|TRUNCATE)\s+(?:INTO\s+)?public\./i);
});

test('employee registration insert policy requires an authenticated same-company actor and employee marker', () => {
  assert.match(registrationPolicySql, /CREATE POLICY users_employee_registration ON public\.users\s+FOR INSERT/i);
  assert.match(registrationPolicySql, /app\.current_company_id/i);
  assert.match(registrationPolicySql, /app\.employee_registration_actor_membership_id/i);
  assert.match(registrationPolicySql, /app\.employee_registration_employee_id/i);
  assert.match(registrationPolicySql, /actor\.status\s*=\s*'ACTIVE'/i);
  assert.match(registrationPolicySql, /permission\.permission_key\s*=\s*ANY/i);
  assert.doesNotMatch(registrationPolicySql, /USING\s*\(\s*true\s*\)|WITH CHECK\s*\(\s*true\s*\)/i);
  assert.doesNotMatch(registrationPolicySql, /\b(?:DROP|DISABLE|FORCE)\b/i);
});

test('employee migrations remain numbered and ordered after the existing migration history', async () => {
  const migrations = await loadMigrationFiles(
    fileURLToPath(new URL('../database/migrations/', import.meta.url))
  );
  const migration = migrations.find(item => item.version === '019');
  assert.equal(migration?.filename, '019_employee_membership_fk_schema.sql');
  assert.equal(migrations.find(item => item.version === '020')?.filename,
    '020_employee_registration_user_rls.sql');
  assert.equal(migrations.at(-1)?.version, '020');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TargetVerificationError,
  validateConfiguration,
  validateIdentities,
  validateTestDatabaseIdentity,
  validateTestRuntimeRole,
  validateVerifiedTlsUrl
} from '../scripts/verify-test-target-lib.mjs';

const baseEnvironment = {
  DATABASE_URL: 'postgresql://prod-user:secret@prod.invalid/neondb?sslmode=verify-full',
  TEST_DATABASE_URL: 'postgresql://test-user:secret@test.invalid/neondb?sslmode=verify-full',
  TEST_DATABASE_ADMIN_URL: 'postgresql://admin-user:secret@test.invalid/neondb?sslmode=verify-full',
  TEST_NEON_BRANCH_ID: 'test-branch',
  NEON_PROJECT_ID: 'expected-project',
  PRODUCTION_NEON_BRANCH_ID: 'production-branch',
  DATABASE_SSL: 'true'
};

const validIdentities = {
  test: {
    database_name: 'neondb',
    project_id: 'expected-project',
    branch_id: 'test-branch',
    current_user: 'nexora_test_runtime'
  },
  testAdmin: {
    database_name: 'neondb',
    project_id: 'expected-project',
    branch_id: 'test-branch',
    current_user: 'nexora_test_admin'
  },
  expectedBranch: 'test-branch',
  expectedProductionBranch: 'production-branch',
  expectedProject: 'expected-project'
};

test('missing administrator URL is rejected without exposing URLs', () => {
  assert.throws(
    () => validateConfiguration({ ...baseEnvironment, TEST_DATABASE_ADMIN_URL: '' }),
    error => error instanceof TargetVerificationError
      && /TEST_DATABASE_ADMIN_URL is required/.test(error.message)
      && !error.message.includes('secret')
  );
});

test('missing test branch ID is rejected', () => {
  assert.throws(
    () => validateConfiguration({ ...baseEnvironment, TEST_NEON_BRANCH_ID: '' }),
    /TEST_NEON_BRANCH_ID is required/
  );
});

test('missing expected project or production branch identity is rejected', () => {
  assert.throws(
    () => validateConfiguration({ ...baseEnvironment, NEON_PROJECT_ID: '' }),
    /NEON_PROJECT_ID is required/
  );
  assert.throws(
    () => validateConfiguration({ ...baseEnvironment, PRODUCTION_NEON_BRANCH_ID: '' }),
    /PRODUCTION_NEON_BRANCH_ID is required/
  );
});

test('test runtime or administrator URL resolving to production is rejected before connecting', () => {
  assert.throws(
    () => validateConfiguration({
      ...baseEnvironment,
      TEST_DATABASE_URL: 'postgresql://test-user:secret@prod.invalid/neondb?sslmode=verify-full'
    }),
    /must not resolve to the production/
  );
  assert.throws(
    () => validateConfiguration({
      ...baseEnvironment,
      TEST_DATABASE_ADMIN_URL: 'postgresql://admin-user:secret@prod.invalid/neondb?sslmode=verify-full'
    }),
    /must not resolve to the production/
  );
});

test('wrong Neon branch is rejected', () => {
  assert.throws(
    () => validateIdentities({
      ...validIdentities,
      test: { ...validIdentities.test, branch_id: 'other-branch' }
    }),
    /branch/
  );
});

test('wrong Neon project is rejected', () => {
  assert.throws(
    () => validateIdentities({
      ...validIdentities,
      testAdmin: { ...validIdentities.testAdmin, project_id: 'other-project' }
    }),
    /project/
  );
});

test('production branch collision is rejected', () => {
  assert.throws(
    () => validateConfiguration({
      ...baseEnvironment,
      TEST_NEON_BRANCH_ID: 'production-branch'
    }),
    /must differ from PRODUCTION_NEON_BRANCH_ID/
  );
  assert.throws(
    () => validateIdentities({
      ...validIdentities,
      test: { ...validIdentities.test, branch_id: 'production-branch' },
      testAdmin: { ...validIdentities.testAdmin, branch_id: 'production-branch' },
      expectedBranch: 'production-branch'
    }),
    /PRODUCTION_NEON_BRANCH_ID/
  );
});

test('runtime and administrator connections must resolve to the same project, branch, and database', () => {
  assert.throws(
    () => validateIdentities({
      ...validIdentities,
      testAdmin: { ...validIdentities.testAdmin, database_name: 'otherdb' }
    }),
    /different Neon targets/
  );
  assert.throws(
    () => validateIdentities({
      ...validIdentities,
      testAdmin: { ...validIdentities.testAdmin, current_user: validIdentities.test.current_user }
    }),
    /separate PostgreSQL roles/
  );
});

test('insecure SSL configuration is rejected', () => {
  assert.throws(
    () => validateVerifiedTlsUrl(
      'TEST_DATABASE_URL',
      'postgresql://test.invalid/neondb?sslmode=require'
    ),
    /verify-full/
  );
  assert.throws(
    () => validateConfiguration({ ...baseEnvironment, DATABASE_SSL: 'false' }),
    /DATABASE_SSL=true/
  );
});

test('test runtime role must report explicit non-superuser and no-BYPASSRLS values', () => {
  assert.throws(
    () => validateTestRuntimeRole({ is_superuser: true, bypass_rls: false }),
    /superuser/
  );
  assert.throws(
    () => validateTestRuntimeRole({ is_superuser: false, bypass_rls: true }),
    /BYPASSRLS/
  );
  assert.throws(
    () => validateTestRuntimeRole({ is_superuser: null, bypass_rls: false }),
    /superuser/
  );
});

test('single test-database identity validation uses only authoritative Neon settings', () => {
  const config = validateConfiguration(baseEnvironment);
  assert.doesNotThrow(() => validateTestDatabaseIdentity({
    ...validIdentities.test,
    is_superuser: false,
    bypass_rls: false
  }, config));
});

test('administrator URL cannot be the exact runtime or production URL', () => {
  assert.throws(
    () => validateConfiguration({
      ...baseEnvironment,
      TEST_DATABASE_ADMIN_URL: baseEnvironment.TEST_DATABASE_URL
    }),
    /must be separate/
  );
});

import { samePostgresTarget } from '../src/config/postgresConnection.js';

export class TargetVerificationError extends Error {}

export function validateConfiguration(environment) {
  const productionUrl = environment.DATABASE_URL?.trim();
  const testUrl = environment.TEST_DATABASE_URL?.trim();
  const testAdminUrl = environment.TEST_DATABASE_ADMIN_URL?.trim();
  const expectedBranch = environment.TEST_NEON_BRANCH_ID?.trim();
  const expectedProductionBranch = environment.PRODUCTION_NEON_BRANCH_ID?.trim();
  const expectedProject = environment.NEON_PROJECT_ID?.trim();

  if (!productionUrl || !testUrl) {
    throw new TargetVerificationError('DATABASE_URL and TEST_DATABASE_URL are required.');
  }
  if (!testAdminUrl) {
    throw new TargetVerificationError('TEST_DATABASE_ADMIN_URL is required; production/test URLs cannot be used for administration.');
  }
  if (!expectedBranch) {
    throw new TargetVerificationError('TEST_NEON_BRANCH_ID is required.');
  }
  if (!expectedProject) {
    throw new TargetVerificationError('NEON_PROJECT_ID is required; obtain the expected project ID from Neon.');
  }
  if (!expectedProductionBranch) {
    throw new TargetVerificationError('PRODUCTION_NEON_BRANCH_ID is required to reject the production branch without connecting to production.');
  }
  if (expectedBranch === expectedProductionBranch) {
    throw new TargetVerificationError('TEST_NEON_BRANCH_ID must differ from PRODUCTION_NEON_BRANCH_ID.');
  }
  if (testAdminUrl === productionUrl || testAdminUrl === testUrl) {
    throw new TargetVerificationError('TEST_DATABASE_ADMIN_URL must be separate from production/test runtime URLs.');
  }
  if (samePostgresTarget(testUrl, productionUrl)
    || samePostgresTarget(testAdminUrl, productionUrl)) {
    throw new TargetVerificationError('Test database URLs must not resolve to the production host and database.');
  }
  if (environment.DATABASE_SSL?.trim().toLowerCase() !== 'true') {
    throw new TargetVerificationError('DATABASE_SSL=true is required.');
  }

  for (const [name, value] of [['TEST_DATABASE_URL', testUrl], ['TEST_DATABASE_ADMIN_URL', testAdminUrl]]) {
    validateVerifiedTlsUrl(name, value);
  }

  return {
    testUrl,
    testAdminUrl,
    expectedBranch,
    expectedProductionBranch,
    expectedProject
  };
}

export function validateVerifiedTlsUrl(name, connectionString) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new TargetVerificationError(`${name} is not a valid database URL.`);
  }
  const sslMode = url.searchParams.get('sslmode')?.toLowerCase();
  if (sslMode !== 'verify-full') {
    throw new TargetVerificationError(`${name} must use sslmode=verify-full.`);
  }
}

export function withVerifiedTls(connectionString) {
  validateVerifiedTlsUrl('Database URL', connectionString);
  const url = new URL(connectionString);
  url.searchParams.set('sslmode', 'verify-full');
  url.searchParams.delete('uselibpqcompat');
  return url.toString();
}

export function validateIdentities({
  test,
  testAdmin,
  expectedBranch,
  expectedProductionBranch,
  expectedProject
}) {
  validateSingleIdentity(test, { expectedBranch, expectedProductionBranch, expectedProject });
  validateSingleIdentity(testAdmin, { expectedBranch, expectedProductionBranch, expectedProject });
  if (!test.current_user || !testAdmin.current_user) {
    throw new TargetVerificationError('Test runtime or administrator PostgreSQL role identity is unavailable.');
  }
  if (test.current_user === testAdmin.current_user) {
    throw new TargetVerificationError('Test runtime and administrator URLs must use separate PostgreSQL roles.');
  }
  if (test.project_id !== testAdmin.project_id
    || test.branch_id !== testAdmin.branch_id
    || test.database_name !== testAdmin.database_name) {
    throw new TargetVerificationError('Test runtime and administrator URLs resolve to different Neon targets.');
  }
}

function validateSingleIdentity(identity, { expectedBranch, expectedProductionBranch, expectedProject }) {
  if (!identity?.database_name || !identity.project_id || !identity.branch_id) {
    throw new TargetVerificationError('Test project, branch, or database identity is unavailable from PostgreSQL.');
  }
  if (identity.project_id !== expectedProject) {
    throw new TargetVerificationError('Test database project identity does not match NEON_PROJECT_ID.');
  }
  if (identity.branch_id !== expectedBranch) {
    throw new TargetVerificationError('Test/test-administrator branch does not match TEST_NEON_BRANCH_ID.');
  }
  if (identity.branch_id === expectedProductionBranch) {
    throw new TargetVerificationError('Test database resolves to PRODUCTION_NEON_BRANCH_ID.');
  }
}

export function validateTestDatabaseIdentity(identity, {
  expectedBranch,
  expectedProductionBranch,
  expectedProject
}) {
  validateSingleIdentity(identity, { expectedBranch, expectedProductionBranch, expectedProject });
}

export function validateTestRuntimeRole(identity) {
  if (identity?.is_superuser !== false) {
    throw new TargetVerificationError('Test runtime role must not be a superuser.');
  }
  if (identity?.bypass_rls !== false) {
    throw new TargetVerificationError('Test runtime role must not have BYPASSRLS.');
  }
}


# NEXORA Phase 1 Final Database Safety Audit

**Date:** 2026-12-30
**Final status:** BLOCKED

## 1. Database Identity Verification

### Production

The repository read-only production inspection identified:

- Database name: `neondb`
- PostgreSQL/Neon role used for application inspection: `neondb_owner`
- Production/connection role status: non-superuser
- Production/connection role BYPASSRLS: true
- Project ID: `late-bonus-67970419`
- Branch ID: `br-shiny-frog-bnvkquy1`

The production owner role is not suitable as the test runtime role because it may bypass RLS.

### Test configuration

The test endpoint is configured for:

- Database name: `neondb` (configured, but not freshly authenticated)
- Runtime role: `nexora_phase1_test`
- Administrator role: configured separately
- Configured test branch: `br-super-hall-bntlxw99`
- Configured Neon project: `late-bonus-67970419`
- Configured production branch: `br-shiny-frog-bnvkquy1`

Identity verification did not pass because both configured test credentials rejected password authentication.

As a result, actual test project ID, test branch ID, test database name, test runtime role privileges, and test administrator role privileges are not freshly verified.

## 2. Test Role Security

The test database verifier is fail-closed and requires:

- `TEST_DATABASE_URL`
- `TEST_DATABASE_ADMIN_URL`
- Test and production URLs to be different
- Verified SSL `sslmode=verify-full`
- Test runtime role that is not a superuser
- Test runtime role with `rolbypassrls=false`
- Test runtime and administrator roles that are not the same PostgreSQL role
- Test runtime and administrator connections resolving to the same project, branch, and database
- Test branch differing from the production branch

The runtime authentication currently fails before privilege checks can execute.

The existing `provision-phase1-test-role.mjs` script is designed to:

- Reject test administration connecting to production
- Verify the test branch
- Reject a superuser administration role
- Create or update `nexora_phase1_test`
- Set `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`, and `NOBYPASSRLS`
- Grant only required database/schema/table/sequence privileges

This is the appropriate manual role provisioning design, but it must not be run until the test administrator URL is valid and the test endpoint is positively identified.

Proposed role SQL is present in `scripts/provision-phase1-test-role.mjs`:

```sql
ALTER ROLE nexora_phase1_test
  PASSWORD <generated-secret>
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION
  NOBYPASSRLS LOGIN;
```

For a new role:

```sql
CREATE ROLE nexora_phase1_test
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION
  NOBYPASSRLS LOGIN
  PASSWORD <generated-secret>;
```

The password must be generated and stored by an authorized operator; it must not be written into source code or reports.

## 3. RLS Safety

Production RLS findings:

- `nexora_company_app` is non-superuser and `rolbypassrls=false`.
- The inspected core tenant tables have RLS enabled.
- Production tenant policies are present for ERP and company tables.
- The inspected core tenant tables did not force RLS.

The test role cannot yet be authenticated or catalog-verified.

Existing integration tests require the test runtime role to have:

- `is_superuser=false`
- `rolbypassrls=false`

No RLS weakening or production role change was performed.

## 4. Integration Test Readiness

Integration infrastructure inspected:

- `scripts/run-integration-tests.mjs`
- `scripts/verify-test-target.mjs`
- `scripts/verify-test-database.mjs`
- `src/config/db.js`
- `test/integration/phase1-safety.test.js`
- `test/integration/employee-registration.test.js`

The integration runner is fail-closed:

1. Sets `NODE_ENV=test`.
2. Runs target identity verification.
3. Runs test database role verification.
4. Refuses to continue if either verifier fails.
5. Runs integration tests only after both verifiers pass.

Test database pools select `TEST_DATABASE_URL` only and do not fall back to `DATABASE_URL`.

`employee-registration.test.js` creates isolated fixtures inside transactions and rolls them back.

Integration tests have not run because authentication verification failed.

## 5. Direct DATABASE_URL Script Classification

### Read-only

- `audit-database-structure.mjs`
- `inspect-*.mjs`
- `verify-company-rls.mjs`
- `stage1-inspect.mjs`
- `stage1-employee-audit.mjs`
- `stage2-security-evidence.mjs`
- `verify-cvc-schema.mjs`
- `verify-cvc-values.mjs`
- `inspect-cvc-mapping.mjs`
- `inspect-cvc-values.mjs`
- `inspect-tenant-roles.mjs`
- `test-schema-baseline.mjs inspect`

These should remain read-only and must not receive production write credentials unless explicitly required.

### Development or production migration

- `apply-migrations.mjs`
- `apply-active-companies-default.mjs`
- `apply-platform-rbac-tiers.mjs`
- `apply-test-employee-migration.mjs`

`apply-migrations.mjs` requires explicit development/production target selection and a production write acknowledgment. It refuses test runner mode.

Test migration helpers require verified test identity and observed baseline evidence.

### Seed or cleanup

- `seed-super-admin.mjs`
- `seed-company-permissions.mjs`
- `seed-company-starter-roles.mjs`
- `create-company-test-account.mjs`
- `provision-company-test-admin.mjs`
- `provision-phase1-test-role.mjs`

These perform or can perform database writes.

- `seed-super-admin.mjs` is guarded by `requireExplicitDatabaseTarget`.
- `seed-company-permissions.mjs` and `seed-company-starter-roles.mjs` lack the migration target guard and must be treated as administrative writes.
- `create-company-test-account.mjs` contains fixed test identity/password data and writes to `DATABASE_URL`; it must not be used against production.
- `provision-company-test-admin.mjs` performs role/grant DML and also lacks an explicit target guard.
- `provision-phase1-test-role.mjs` is test-only but should only use `TEST_DATABASE_ADMIN_URL` and a separately approved test branch.

### Administrative

- Super Admin seeding
- Test role provisioning
- Test company provisioning
- Company role/permission provisioning
- Migration execution

These require explicit approval and target separation.

## 6. Environment Configuration

`.env.example` documents:

- `DATABASE_URL`
- `TEST_DATABASE_URL`
- `TEST_DATABASE_ADMIN_URL`
- Test/production Neon branch IDs
- Neon project ID
- SSL requirements
- Fail-closed test behavior
- Safe test setup

The test target implementation also rejects same-host/same-database production collisions and requires verified TLS.

The local test database URL and administrator URL currently cannot authenticate.

## 7. Administrator Authentication Findings

Two authentication failures were observed:

- Runtime role authentication failed for `nexora_phase1_test`.
- Administrator role authentication failed for the configured administrator role.

The backup test is unrelated to PostgreSQL authentication.

No administrator password was printed, changed, or used for login.

The required manual configuration is:

1. Obtain a valid test runtime role password and update the test runtime URL securely.
2. Obtain a valid test administrator role credential with test-only administrative privileges.
3. Confirm the test role and administrator role are separate PostgreSQL roles.
4. Confirm the test branch and project IDs from the Neon console.
5. Re-run `npm run test:verify-target`.
6. Re-run `node scripts/verify-test-database.mjs`.
7. Review all results before integration tests.

Do not use `neondb_owner` or another production-capable/BYPASSRLS role as the test runtime role.

## 8. Exact Remaining Blockers

1. Test runtime password authentication fails.
2. Test administrator password authentication fails.
3. Test role privileges cannot be verified.
4. Test database identity cannot currently be verified against the expected Neon project/branch.
5. Test branch migration/history readiness remains unverified.
6. No approved isolated test database integration run is available.

## 9. Required Manual Actions

1. Rotate or provision a dedicated test runtime role.
2. Confirm the test runtime role is non-superuser and `NOBYPASSRLS`.
3. Provision or rotate a separate test administrator role.
4. Confirm the administrator role is not superuser.
5. Configure Neon project and branch IDs exactly from the Neon console.
6. Update ignored `.env` values only.
7. Run target and test-database verifiers.
8. Obtain explicit Phase 1 integration-test approval.

## Final Safety Status

**BLOCKED**

Production database identities and RLS configuration were read-only inspected. Unit tests remain passed, but Phase 1 integration readiness is not approved.

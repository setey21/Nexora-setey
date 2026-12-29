# Test-branch security source changes

## Status

Source preparation only. No database role, RLS, migration or record change was performed.

## Added

- `scripts/verify-test-target.mjs`
- `scripts/verify-test-target-lib.mjs`
- `test/verifyTestTarget.test.js`
- npm script `test:verify-target`

## Behavior

The verifier requires:

- `DATABASE_URL`
- `TEST_DATABASE_URL`
- `TEST_DATABASE_ADMIN_URL`
- `TEST_NEON_BRANCH_ID`

It:

- rejects missing administrator or branch configuration;
- rejects administrator URLs that are identical to runtime or production URLs;
- rejects wrong project, wrong branch and production/test branch collisions;
- uses `sslmode=verify-full` and `rejectUnauthorized: true`;
- verifies production/test/test-administrator Neon project and branch identities;
- rejects test runtime superuser or `BYPASSRLS`;
- never falls back to production or test URLs for administration.

Current local result: BLOCKED because `TEST_DATABASE_ADMIN_URL` is missing.

ERP voucher implementation remains blocked by unresolved security gate and missing test administrator/branch configuration.

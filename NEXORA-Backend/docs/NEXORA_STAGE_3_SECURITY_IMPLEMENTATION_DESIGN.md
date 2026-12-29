# NEXORA Stage 3 — Security Implementation Design

## Status

DESIGN ONLY — no database or role change is authorized.

## Required reviewed artifacts

1. Least-privilege role SQL.
2. ERP direct-table RLS policies.
3. Line-table parent ownership policies.
4. Companies access policy.
5. Test fixtures and non-bypass test role.
6. Rollback/recovery procedure.
7. Migration ledger/checksum/advisory-lock design.
8. Backend tenant-context/runtime changes.

## Test gate

Before test execution:

- verify expected Neon project, branch, endpoint and database;
- verify test role is non-superuser and non-BYPASSRLS;
- verify `TEST_DATABASE_ADMIN_URL` only if provisioning is required;
- verify no fallback to production credentials;
- verify certificate validation;
- obtain explicit test-branch migration approval.

## Runtime gate

Before claiming tenant isolation:

- two-company fixtures;
- read/update/delete/insert cross-company tests;
- missing/invalid context tests;
- pooled connection reuse test;
- parent/reference ownership tests;
- application role (not owner/admin) used for tests.

No migration or security change is applied by this stage.

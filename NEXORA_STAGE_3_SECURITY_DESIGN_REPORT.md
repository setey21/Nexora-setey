# NEXORA Stage 3 Security Design Report

Date: 2026-12-27

## Status

DESIGN ONLY / APPROVAL REQUIRED.

## Inspected

- Existing Stage 2.1 evidence report.
- Existing database verifier and migration guard.
- Backend shared pool, transaction and company-context utilities.
- Existing RLS and role evidence.

## Source changes

- Added read-only `scripts/stage2-security-evidence.mjs`.
- Added `stage2:security-evidence` npm script.
- Added `NEXORA_DATABASE_SECURITY_DESIGN.md`.
- Added `NEXORA_STAGE_3_SECURITY_IMPLEMENTATION_DESIGN.md`.

## Database changes

None.

## Security design

- Dedicated non-bypass company application role.
- Transaction-local tenant context.
- Direct ERP RLS policy shape.
- Line-table parent ownership requirements.
- Companies/Super Admin separation.
- Least-privilege grants and security-definer review.
- Test-branch migration gate.

## Tests

Read-only audit script syntax/execution passed for production and test connections. No database write or RLS test was executed.

## Blockers

- Test-branch migration/admin approval.
- Complete role/grant and function/default-privilege evidence.
- Runtime two-company RLS and parent-reference tests.
- Production role remediation requires separate approval.

## Next gate

Review and approve test-branch security implementation. No Stage 3 database changes or ERP modules are authorized by this report.

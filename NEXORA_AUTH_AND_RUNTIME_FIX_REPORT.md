# NEXORA Authentication and Neon Runtime Fix Report

**Date:** 2026-12-30
**Scope:** Company authentication, dedicated runtime configuration, and CORS/cookie behavior
**Production database writes:** None

## Root Cause of the 401

The primary `/auth/me` 401 cause was session resolution without transaction-local company context.

When a dedicated non-BYPASSRLS role is used, RLS on `public.user_sessions` hides the session unless:

1. `app.session_token_hash` is set for session bootstrap.
2. The matching session is read.
3. `app.current_company_id` is set to the trusted session company.
4. Membership and company resolution continue on the same connection.

The previous `currentMembership` implementation queried session, membership, users, and companies without setting either bootstrap or company context.

The frontend also needed same-origin production support. It previously treated a missing `VITE_API_URL` as an error instead of allowing a same-origin production request.

## Files Modified

- `NEXORA-Backend/src/routes/company.js`
- `NEXORA-Backend/src/middleware/companyAuth.js`
- `NEXORA-Backend/src/services/companyContext.js`
- `NEXORA-Backend/src/config/db.js`
- `NEXORA-Backend/src/config/env.js`
- `NEXORA-Backend/src/routes/erpSales.js`
- `NEXORA-Backend/src/routes/erpInventory.js`
- `NEXORA-Backend/src/routes/erpParties.js`
- `NEXORA-Backend/src/routes/erpAccounting.js`
- `NEXORA-Backend/src/routes/company.js`
- `NEXORA/src/services/authApi.js`
- `NEXORA-Backend/scripts/verify-company-runtime-config.mjs`
- `NEXORA-Backend/test/businessOperations.test.js`
- `NEXORA-Backend/test/postgresConnection.test.js`
- `NEXORA-Backend/test/companyBackups.test.js`
- `NEXORA-Backend/database/migrations/PROPOSED_PHASE1_COMPANY_RUNTIME_ROLE.sql`

## Authentication Fix Implemented

- Company login now runs inside one PostgreSQL transaction.
- CVC/bootstrap hash is set for company lookup.
- The authenticated company ID is set transaction-locally after the company is resolved.
- User and membership queries run on the same connection.
- Session is created in the same transaction.
- Cookie is created after database commit.
- `/auth/me` now uses session bootstrap before company context resolution.
- Missing, invalid, and expired sessions are fail-closed.
- Logout clears the session cookie with matching cookie attributes.
- Frontend `credentials: include` is preserved.
- Frontend now supports same-origin production API paths.
- Cross-origin deployments still require `VITE_API_URL`, matching CORS origins, and explicit cookie policy configuration.

## Cookie/CORS Configuration

Local development defaults remain:

- `SameSite=Lax`
- `Secure=false`
- `HttpOnly=true`
- Cookie path `/`
- Frontend `localhost:5173` allowed
- Backend `localhost:4000`

Production same-origin deployments require no cookie policy change.

Cross-site production deployments require explicit review of:

- `SESSION_COOKIE_SAMESITE=none`
- `SESSION_COOKIE_SECURE=true`
- Matching frontend origin in `FRONTEND_ORIGIN`
- Matching `VITE_API_URL`

The settings are not disabled or guessed.

## Runtime Configuration Status

- `COMPANY_DATABASE_URL`: **Not configured**
- Dedicated runtime role: **Not connected**
- Actual role: **Not verified**
- Database name: **Not newly verified through the dedicated role**
- Live RLS: **Not verified**
- Super Admin live authentication: **Not verified**

The dedicated runtime verifier returned:

`COMPANY_DATABASE_URL is not configured.`

No fallback to `neondb_owner` was attempted when `COMPANY_DATABASE_URL` was absent; the application currently retains the existing `DATABASE_URL` fallback behavior. This is not a successful dedicated runtime connection.

## RLS and Session Bootstrap

The proposed role migration includes bootstrap policies for:

- `public.user_sessions`
- `public.companies`

These policies require reviewed database migration approval before execution.

No RLS policy was disabled and no role was granted `BYPASSRLS` or `SUPERUSER`.

## Tests

- Focused authentication/runtime tests: **32 passed**
- Backup tests: **14 passed**
- Full backend unit suite: **164 passed**
- Frontend production build: **Passed**

The full suite was run after the authentication repair.

## Live Neon and Cash Sale Status

- Real Neon company-runtime connection: **Not verified**
- Real company login: **Not verified**
- Real `/auth/me`: **Not verified**
- Real RLS company isolation: **Not verified**
- Real Super Admin authentication: **Not verified**
- Genuine production Cash Sale persistence: **Not verified**

No production sale or database record was created.

## Remaining Neon Actions

1. Configure `COMPANY_DATABASE_URL` in the ignored backend `.env`.
2. Enable LOGIN for `nexora_company_app`.
3. Assign a secure password without printing or committing it.
4. Obtain explicit approval to execute the proposed role migration.
5. Run:
   `node scripts/verify-company-runtime-config.mjs`
6. Run isolated test database integration verification.
7. Obtain explicit approval before any genuine production Cash Sale.

# NEXORA Full-Stack Implementation Inventory

**Date:** 2026-12-30
**Scope:** Phase 1 inventory plus database runtime/tenant-context implementation
**Database writes:** None

## Frontend Routes

- Company login and password recovery
- Dashboard
- Calendar
- Activity log
- Security
- System settings
- Super Admin login and dashboard
- Generic modules under `/module/:moduleKey`

## Existing Frontend Areas

- System settings and access management
- Business libraries
- Customers and suppliers
- Employees
- Cash and credit sales
- Inventory and warehouse operations
- Accounting and reports
- Backups

Many GenericModule pages still contain legacy localStorage fallback code. Real ERP paths must be kept isolated per module and must not silently merge demo records into live transactions.

## Backend Route Groups

- Company and authentication: `src/routes/company.js`
- Parties, customers, suppliers, employees, stores: `erpParties.js`
- Inventory: `erpInventory.js`
- Procurement: `erpProcurement.js`
- Warehouse operations: `erpWarehouse.js`
- Sales: `erpSales.js`
- Accounting: `erpAccounting.js`
- Backups: `companyBackups.js`
- Super Admin: `superAdmin.js`
- System settings: `generalSettings.js`

## Implemented Runtime Integration

- Added `COMPANY_DATABASE_URL` support to the existing PostgreSQL pool.
- Production use prefers `COMPANY_DATABASE_URL` and can retain `DATABASE_URL` as a fallback.
- Added pool-context clearing for company and session custom settings.
- Updated authentication to resolve sessions from a checked-out database client.
- Added transaction-local company context setting for Cash Sales and related sales operations.
- Added read-only company transactions for:
  - Sales
  - Stock balances
  - Parties
  - Stores
  - Items
  - Accounting, payments, tax rates, and fiscal periods
- Updated ERP item listing to use the company read-only transaction helper.

## Proposed Role Migration

The reviewed migration is:

- `NEXORA-Backend/database/migrations/PROPOSED_PHASE1_COMPANY_RUNTIME_ROLE.sql`

It proposes:

- `nexora_company_app` with `NOSUPERUSER NOBYPASSRLS`.
- Public-schema access for existing application tables.
- Sequence and default privilege grants for public application objects.
- Revoke schema/table/sequence/function access from `nexora_super_admin`.
- Session bootstrap RLS policy for `public.user_sessions`.

The migration was not executed.

## Cash Sales Status

- Implemented server-authoritative item price and tax calculation.
- Implemented company-scoped item/store/customer validation.
- Implemented stock movement locking and rollback design.
- Implemented payment and allocation creation.
- Implemented accounting journal fail-safe and balanced journal preparation.
- Implemented idempotency and duplicate-sale protection.
- Unit tested.
- Live Neon persistence not tested.

## Remaining Blocked Work

- Enable a valid `nexora_company_app` login credential.
- Add `COMPANY_DATABASE_URL` to the deployment environment.
- Review and execute the proposed role migration.
- Verify test/production role and Neon branch identity.
- Run real Neon integration tests.
- Complete frontend/localStorage cleanup for modules outside Cash Sales.
- Verify mobile workflows against real APIs.

## Verification

- Focused runtime and Cash Sales tests: 24 passed.
- Complete backend unit suite: 162 passed.
- Frontend build: passed.
- Real Neon integration: not verified.

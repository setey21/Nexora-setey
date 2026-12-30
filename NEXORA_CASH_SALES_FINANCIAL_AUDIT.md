# NEXORA Cash Sales Financial Audit

**Date:** 2026-12-30
**Scope:** Static source audit, mock/unit tests, frontend build
**Database writes:** None

## Existing Implementation Findings

- Cash Sales uses real company, item, customer, store, and stock APIs.
- Cash Sales no longer merges browser/localStorage demo items into the trade-element list.
- The backend previously trusted browser-provided unit price, tax, and discount values for totals.
- Sale creation used the browser totals and did not fetch the authoritative item selling price or item tax configuration.
- Confirmation-time stock movement already used `FOR UPDATE` on `erp_stock_balances` and the existing transactional stock ledger.
- The previous confirmation flow did not create `erp_payments` or `erp_payment_allocations`.
- The existing accounting route creates balanced journal entries separately, but Cash Sales confirmation does not atomically create the matching journal entry.

## Financial Calculation Findings

The Cash Sales route now:

- Queries active same-company item masters with `selling_price`.
- Uses `erp_items.selling_price` instead of browser unit price.
- Rejects missing or invalid item selling prices.
- Rejects missing, invalid, inactive, or unknown item tax configuration.
- Uses item JSON attributes such as `tax` and existing `erp_tax_rates`.
- Supports explicit values including VAT percentage, zero-rated, exempt, and no-tax metadata.
- Ignores browser unit-price and browser-tax values for the authoritative calculation.
- Revalidates quantity and discount values server-side.
- Rejects discounts greater than the gross line subtotal.
- Calculates gross, discount, tax, line total, and voucher total in the backend.
- Returns the authoritative sale and line totals from sale creation.

## Pricing Security

- Browser-supplied company IDs are not used for tenant identity.
- Item ownership is enforced by `company_id` and active status.
- Item rows are selected with `FOR UPDATE` during the create transaction.
- Browser line totals and grand totals are not accepted as a financial source of truth.
- Tax and discount values must satisfy server validation.

## Inventory Findings

- Store and item ownership are validated against the authenticated company.
- Active store and active item status are required.
- Confirmation rechecks tracked items and invokes `applyStockMovement`.
- `applyStockMovement` locks the existing stock balance row with `FOR UPDATE`.
- Insufficient stock is rejected and the transaction is rolled back.
- Negative stock behavior remains governed by `company_preferences.negative_stock_allowed`.
- Sale, stock movement, payment, allocation, audit, and voucher operations are in one database transaction at confirmation where implemented.

Concurrency evidence remains pending integration testing. The code has locking and rollback design, but live concurrent oversell prevention is not claimed here.

## Payment and Accounting Findings

The existing live catalog contains:

- `erp_payments`
- `erp_payment_allocations`
- `erp_chart_of_accounts`
- `erp_journal_entries`
- `erp_journal_entry_lines`

Cash Sale confirmation now prepares:

- A `RECEIPT` payment record for a confirmed cash sale.
- An allocation of `SALE` / sale ID to the payment.
- A backend payment number using `nextDocumentNumber`.
- Duplicate allocation prevention through an existing allocation lookup.
- Same-confirmation-transaction rollback behavior.

Accounting journal creation remains pending:

- The system has no verified business account-code mapping for Cash Sales, revenue, tax payable, cost of goods, and inventory.
- No journal entry is fabricated from assumed account codes.
- The existing separate journal-entry service remains the correct reuse point.
- Final sale/payment/journal atomic integration requires isolated database approval and integration verification.

## Files Changed

- `NEXORA/src/pages/GenericModule.jsx`
- `NEXORA-Backend/src/routes/erpSales.js`
- `NEXORA-Backend/test/businessOperations.test.js`
- `NEXORA-Backend/.env` — removed an unintended literal line-ending suffix from the test database URL.
- `NEXORA-Backend/test/companyBackups.test.js` — previously hardened independently; preserved.
- `NEXORA_CASH_SALES_FINANCIAL_AUDIT.md`

## Tests Executed

### Focused Financial Tests

- 33 focused tests passed.
- Covers item-master authority, browser price/tax manipulation, invalid quantity, invalid discount, missing/invalid tax, cross-company item rejection, and duplicate payment preparation.

### Complete Unit Suite

- **157 tests passed, 0 failed**

### Frontend Build

- Vite production build passed.

## Administrator URL Findings

The test configuration contains separate runtime and administrator database URLs and Neon identifiers.

The administrator error is separate from the backup test:

- The backup failure was from a local loopback HTTP server.
- The administrator URL failure is a PostgreSQL authentication/role configuration issue.
- The test database URL previously contained an unintended literal `\n`; it was removed.
- The administrator URL password and role remain local secret configuration and were not printed or changed.
- Reconnection and test-target verification remain blocked until the test role and administrator credentials are manually verified as valid.

## Remaining Database-Dependent Work

- Approve an isolated test database.
- Verify test runtime and administrator URLs against the intended Neon branch.
- Execute mock-free sale integration tests.
- Verify database tax configuration and item tax metadata.
- Verify payment and allocation schema in the approved test branch.
- Verify chart-of-account mappings.
- Verify journal generation and posting rules.
- Verify concurrent sales use `FOR UPDATE` without overselling.
- Verify rollback restores sale, line, stock, payment, allocation, and journal state together.
- Verify duplicate retry behavior with the same idempotency key.

## Security Issues

- No RLS weakening or bypass was introduced.
- No production database write or migration was executed.
- No Super Admin functionality was modified.
- No credentials or secrets were duplicated into reports.
- Existing company and permission middleware remain in place.

## Final Readiness Status

Static financial integrity implementation is improved and unit-tested.

The following are **not yet live-verifiable**:

- Real item-price and tax data on the live/test database.
- Concurrent stock safety under database load.
- Payment and allocation persistence.
- Accounting journal correctness.
- Duplicate sale/payment behavior against real PostgreSQL constraints.

Production/live financial integrity remains blocked until the isolated test database gate is approved and integration testing is executed.

# NEXORA Cash Sales Implementation Report

**Date:** 2026-12-30
**Scope:** Production-oriented Cash Sales implementation
**Database writes:** None

## 1. Files Changed

- `NEXORA/src/pages/GenericModule.jsx`
- `NEXORA-Backend/src/routes/erpSales.js`
- `NEXORA-Backend/test/businessOperations.test.js`
- `NEXORA_CASH_SALES_IMPLEMENTATION_REPORT.md`

Existing related reports and database configuration files were inspected but not modified for this implementation.

## 2. Functionality Implemented

- Added server-side authoritative item-price and tax resolution.
- Removed browser unit-price and browser-tax fields from the accepted sale-line financial input.
- Added server-side quantity, discount, selling-price, and tax validation.
- Added zero-value Cash Sale rejection.
- Added payment-method validation for known NEXORA methods.
- Added sale idempotency-key support from body or `Idempotency-Key` header.
- Added advisory transaction locking for duplicate idempotency retries.
- Added duplicate sale lookup by company and idempotency metadata.
- Added payment receipt creation during Cash Sale confirmation.
- Added payment allocation creation for the confirmed sale.
- Added Cash Sale journal creation using existing chart-of-accounts and journal tables.
- Added balanced journal validation.
- Added explicit accounting configuration failure instead of silent posting.
- Added explicit overpayment/accounting failure until exchange liability configuration exists.
- Added confirmed-Cash-Sale cancellation fail-safe requiring a dedicated reversal workflow.
- Preserved existing stock ledger locking and rollback behavior.

## 3. Existing Services Reused

- `requireCompanyAuth`
- `hasCompanyPermission`
- `nextDocumentNumber`
- `applyStockMovement`
- `logCompanyAudit`
- Existing `erp_items`
- Existing `erp_tax_rates`
- Existing `erp_stock_balances`
- Existing `erp_stock_movements`
- Existing `erp_payments`
- Existing `erp_payment_allocations`
- Existing `erp_chart_of_accounts`
- Existing `erp_journal_entries`
- Existing `erp_journal_entry_lines`

No competing stock, payment, tax, voucher, or accounting service was created.

## 4. API Endpoints Affected

- `POST /api/v1/company/sales`
- `POST /api/v1/company/sales/:id/confirm`
- `POST /api/v1/company/sales/:id/cancel`

Existing GET and return endpoints were not changed.

## 5. Financial Calculation Behavior

The backend now:

1. Locks active same-company item rows.
2. Reads `erp_items.selling_price`.
3. Reads item tax metadata and active company tax rates.
4. Calculates gross line amount.
5. Revalidates and applies the server-accepted discount.
6. Calculates tax after discount.
7. Calculates line and voucher totals using four-decimal arithmetic.
8. Rejects zero-value Cash Sales.
9. Requires Cash Sale payment to cover the server total.
10. Rejects overpayment until a dedicated exchange-liability account is configured.

Browser unit prices, browser tax rates, browser line totals, and browser grand totals are not authoritative.

## 6. Stock and Payment Transaction Behavior

### Stock

- Store and item ownership remain company-scoped.
- Sale confirmation rechecks active company store and items.
- Tracked items use `applyStockMovement`.
- `erp_stock_balances` is locked with `FOR UPDATE`.
- Negative stock follows `company_preferences.negative_stock_allowed`.
- Insufficient stock throws before commit and rolls back the transaction.

Concurrent oversell behavior is prepared but not live-database verified.

### Payment

- A posted receipt is created only for cash sales with a positive payment.
- Payment number uses `nextDocumentNumber`.
- Payment method is server-validated.
- The receipt is allocated to `SALE` / sale ID.
- Existing allocations are checked before creating a duplicate.
- Sale, payment, allocation, stock, journal, and audit operations share one transaction.

## 7. Accounting Integration Status

Cash Sale confirmation now prepares a posted journal when the required chart accounts exist:

- `1000` Cash on Hand
- `4000` Sales Revenue
- `2100` Tax Payable when tax is present
- `1200` Inventory for tracked lines
- `5000` Cost of Goods Sold for tracked lines

The journal is linked through `source_module='SALE'` and `source_document_id=sale.id`.

If a required active account is missing, the confirmation fails and the full transaction rolls back.

Overpayment is blocked because no verified exchange-liability mapping exists.

Confirmed Cash Sale cancellation is blocked until a dedicated reversal implementation exists.

## 8. Security and Company Isolation

- Company identity derives from `req.companyAuth.company_id`.
- Store and item queries include authenticated company scope.
- Inactive, foreign-company, and unknown items/stores are rejected.
- Parameterized SQL is used.
- Duplicate keys use company-scoped advisory locking.
- RLS is not disabled or weakened.
- Super Admin functionality is unchanged.

## 9. Tests Executed

### Focused Cash Sales tests

- **14 passed, 0 failed**

### Complete backend unit suite

- **159 passed, 0 failed**

The suite uses source and mock/unit validation. It does not verify a live PostgreSQL transaction.

## 10. Frontend Build

Vite production build: **Passed**

## 11. Remaining Blockers

- Test database credentials remain blocked.
- Live Neon integration testing is unavailable.
- Accounting chart account IDs and mappings require integration verification.
- Concurrent stock locking requires database concurrency testing.
- Payment/allocation constraints require database integration verification.
- Journal/stock/payment rollback behavior requires database integration verification.
- Overpayment exchange-liability configuration is missing.
- Confirmed-Cash-Sale reversal workflow is not implemented.

## 12. Feature Classification

| Feature | Status |
|---|---|
| Server-authoritative item price | IMPLEMENTED / UNIT TESTED |
| Server-authoritative tax | IMPLEMENTED / UNIT TESTED |
| Discount and quantity validation | IMPLEMENTED / UNIT TESTED |
| Company/store/item ownership validation | IMPLEMENTED / UNIT TESTED |
| Duplicate sale request prevention | IMPLEMENTED / UNIT TESTED |
| Stock movement and balance locking | IMPLEMENTED |
| Concurrent oversell protection | UNIT-DESIGN ONLY |
| Insufficient-stock rollback | UNIT TESTED / LIVE INTEGRATION BLOCKED |
| Cash payment creation | IMPLEMENTED / UNIT TESTED |
| Payment allocation | IMPLEMENTED / UNIT TESTED |
| Payment duplicate prevention | IMPLEMENTED / UNIT TESTED |
| Balanced accounting journal | IMPLEMENTED / UNIT TESTED |
| Accounting configuration fail-safe | IMPLEMENTED / UNIT TESTED |
| Overpayment handling | BLOCKED / NOT IMPLEMENTED |
| Confirmed Cash Sale reversal | NOT IMPLEMENTED |
| Live PostgreSQL financial integrity | DATABASE INTEGRATION VERIFIED: NO |
| Live concurrent stock integrity | DATABASE INTEGRATION VERIFIED: NO |
| Live accounting correctness | DATABASE INTEGRATION VERIFIED: NO |

# NEXORA ERP Implementation Map — Stage 1

## Scope and evidence limits

The configured production `DATABASE_URL` was inspected through a separate PostgreSQL client with `default_transaction_read_only=on`. PostgreSQL confirmed both the default and active transaction were read-only before metadata collection. All issued SQL statements were SELECT-only. No application endpoint, migration, DML, DDL, grant, revoke, seed, or production-role change was run. The complete catalog output is in [PRODUCTION_DATABASE_READ_ONLY_AUDIT.md](./PRODUCTION_DATABASE_READ_ONLY_AUDIT.md).

The live query returned database `neondb`, session/effective role `neondb_owner`, and Neon project/branch identifiers recorded in the audit report. The expected production branch/project IDs are not configured locally, so the branch's production designation is based on the user's statement, not an independent comparison against Neon Console values.

## Authentication, tenant context, and database safety

- Company requests are authenticated by `requireCompanyAuth`, which resolves a session, membership, user, and company and attaches the verified row to `req.companyAuth`.
- ERP routes commonly include `company_id = $1` filters, but company authentication does not set `app.current_company_id` for every request. The `withCompanyContext` helper is not used as a common ERP query boundary. Some transactions set the local setting themselves; that does not cover all route queries.
- The live session and effective role are both `neondb_owner`: `rolsuper=false`, `rolbypassrls=true`. This is metadata verification, not a tenant-isolation test. RLS policies do not constrain this role.
- All 39 requested `public.erp_*` tables have RLS enabled, `FORCE RLS` disabled, and a `tenant_erp_direct` policy in the live catalog. The policy expressions are included in the audit report. `departments` also has RLS enabled and a `departments_tenant` policy.
- Across the two schemas, 56 of 69 base tables have RLS enabled and none has FORCE RLS. `business_partners`, `company_password_history`, `company_password_reset_challenges`, and the 10 `nexora_super_admin` tables have RLS disabled.
- `007_company_tenant_rls.sql` enables RLS for company tables, including `departments`, but does not enable RLS for ERP tables. The live ERP RLS state therefore cannot be attributed to that migration; the production migration ledger is absent.
- `PHASE_1_3_TEST_ONLY_ERP_RLS.sql` remains test-only and was not run. Production already reports ERP policy definitions, but no migration history establishes when or how they were applied.
- The previous implementation invoked `seedDefaultAccounts()` from financial-position GET handlers. The current code removes those writes: report GETs run in read-only company transactions, and default accounts are added only through an explicit permission-checked POST. No production endpoint was invoked to verify this code change.
- The production audit found `public.company_memberships.memberships_employee_company_fk` references `nexora_super_admin.erp_parties`, while employee registration writes to `public.erp_parties`; tracked migration 015 specifies the latter. This schema drift causes login-enabled employee creation to fail with PostgreSQL `23503`. Corrective migration 019, which preflights existing links, is recorded as applied on the verified `nexora-test` branch only; it has not been applied to production.
- The local environment has `NODE_ENV=development`; normal backend configuration therefore selects `DATABASE_URL`. The audit explicitly used that URL and did not connect to `TEST_DATABASE_URL`. Do not run the application or any write-capable script against this configuration as part of production verification.

## Schema evidence in the repository

All 40 requested tables exist in the live `public` schema. Their actual columns, types, constraints, indexes, RLS flags, and policies are listed in the linked production audit. The final column in the map below describes tracked migration DDL, not live-table existence.

The tracked migrations define only 12 of the requested tables:

- `010_core_erp_operational.sql`: `erp_items`, `erp_parties`, `erp_stores`, `erp_sales`, `erp_sales_lines`, `erp_stock_balances`, `erp_stock_movements`, `erp_documents`, and `erp_document_lines`.
- `017_financial_ledger.sql`: `erp_chart_of_accounts`, `erp_journal_entries`, and `erp_journal_entry_lines`.

The migration definitions include tenant `company_id` columns and selected composite foreign keys/unique constraints. The remaining 28 tables (including `departments`) have no create-table definition in the tracked migrations inspected here, even though they exist in production. The database does not contain `public.nexora_migration_history`, so the available catalog cannot establish which historical scripts created or changed those objects.

There is concrete migration/source drift: live `public.erp_items` has `description`, `category_name`, `unit_name`, `selling_price`, `purchase_price`, and `track_inventory`, which are absent from migration 010. The backend reads/writes these columns and they exist in the audited production schema; this is a migration reproducibility gap, not a live-column absence. No migration should be replayed or generated from assumptions about this difference.

The employee relationship has a separate live-schema mismatch: migration 015 targets `public.erp_parties`, but the production catalog showed the installed `memberships_employee_company_fk` targeting `nexora_super_admin.erp_parties`. The employee registration route inserts into `public.erp_parties` and links that ID in `public.company_memberships`; this is the source of the reported 23503 when an employee login is created. Migration 019 repairs only the FK target and aborts if existing links are not valid public employee rows. It is applied only on the verified `nexora-test` branch. Migration 020 adds the scoped employee-registration user INSERT policy; both migrations remain unapplied to production.

## Forty-table implementation map

“Backend coverage” describes source code only; it does not imply routes or tenant isolation were tested. All 40 rows correspond to tables present in the live database. “Tracked migration DDL” identifies whether the checked-in numbered migrations define the table. UI notes reflect inspected frontend call sites.

| # | Table | Business area / stage | Backend coverage found | Frontend state | Tracked migration DDL |
|---:|---|---|---|---|---|
| 1 | `departments` | Org setup / Stage 2 | Company-scoped list/create/update routes | Company API used by company administration | No create-table DDL; migration 007 defines tenant RLS |
| 2 | `erp_account_balances` | Accounting / Stage 7 | No source references found | No dedicated UI/API usage found | Not defined in inspected migrations |
| 3 | `erp_bank_accounts` | Payments / Stage 6 | No source references found | No dedicated UI/API usage found | Not defined in inspected migrations |
| 4 | `erp_chart_of_accounts` | Accounting setup / Stage 2 | Active account list; default accounts added through explicit authorized initialization; journal references | Financial-position UI uses backend APIs and exposes account initialization when the chart is empty | Defined in migration 017 |
| 5 | `erp_document_lines` | Documents / Stage 3 | No application-source references found | Voucher data currently uses browser storage | Defined in migration 010 |
| 6 | `erp_document_sequences` | Document numbering / Stage 3 | Transactional allocator used by sales, procurement, and warehouse routes | Frontend voucher numbering is generated locally | No create-table definition found |
| 7 | `erp_documents` | Documents / Stage 3 | Generic company operations list/create/update/delete by module key | Generic operation UI persists in browser storage; exported API helpers have no callers found | Defined in migration 010 |
| 8 | `erp_fiscal_periods` | Accounting setup / Stage 2 | No source references found | No dedicated UI/API usage found | Not defined in inspected migrations |
| 9 | `erp_goods_receipt_lines` | Receiving / Stage 4 | Created/read and used during receipt confirmation | Receiving voucher UI currently uses browser storage | No create-table definition found |
| 10 | `erp_goods_receipts` | Receiving / Stage 4 | List/create/confirm routes; sequence allocation | Receiving voucher UI currently uses browser storage | No create-table definition found |
| 11 | `erp_item_batches` | Traceability / Stage 5 | Read/list endpoint only | No dedicated API-backed UI found | Not defined in inspected migrations |
| 12 | `erp_item_consumption_lines` | Consumption / Stage 5 | Created/read during item-consumption confirmation | Consumption voucher UI currently uses browser storage | No create-table definition found |
| 13 | `erp_item_consumptions` | Consumption / Stage 5 | List/create/confirm routes | Consumption voucher UI currently uses browser storage | No create-table definition found |
| 14 | `erp_item_serial_numbers` | Traceability / Stage 5 | Read/list endpoint only | No dedicated API-backed UI found | Not defined in inspected migrations |
| 15 | `erp_items` | Item masters / Stage 2 | Company-scoped item/product/service CRUD | System Library uses company master APIs | Migration 010 baseline; production has six additional fields used by source |
| 16 | `erp_journal_entries` | Ledger / Stage 7 | Journal creation posts entries; financial-position report reads posted entries | Professional Reports uses backend read/create APIs | Defined in migration 017 |
| 17 | `erp_journal_entry_lines` | Ledger / Stage 7 | Journal lines inserted and aggregated by account | Professional Reports uses backend read/create APIs | Defined in migration 017 |
| 18 | `erp_parties` | Business entities / Stage 2 | Customer/supplier/employee list, detail, create, update, deactivate; employee login creation validates company-scoped branch, department, and role references | System Library uses company party APIs | Defined in migration 010 |
| 19 | `erp_payment_allocations` | Payments / Stage 6 | No source references found | No dedicated UI/API usage found | Not defined in inspected migrations |
| 20 | `erp_payments` | Payments / Stage 6 | No source references found | No dedicated UI/API usage found | Not defined in inspected migrations |
| 21 | `erp_purchase_order_lines` | Procurement / Stage 3 | Created/read by purchase-order routes | Purchase-order voucher UI currently uses browser storage | No create-table definition found |
| 22 | `erp_purchase_orders` | Procurement / Stage 3 | List/detail/create/approve routes | Purchase-order voucher UI currently uses browser storage | No create-table definition found |
| 23 | `erp_sales` | Sales / Stage 3 | List/detail/create/confirm/cancel routes | Sales voucher UI currently uses browser storage | Defined in migration 010 |
| 24 | `erp_sales_lines` | Sales / Stage 3 | Created/read during sales lifecycle | Sales voucher UI currently uses browser storage | Defined in migration 010 |
| 25 | `erp_stock_adjustment_lines` | Inventory control / Stage 4 | Created/read during adjustment approval | Adjustment voucher UI currently uses browser storage | No create-table definition found |
| 26 | `erp_stock_adjustments` | Inventory control / Stage 4 | List/create/approve routes | Adjustment voucher UI currently uses browser storage | No create-table definition found |
| 27 | `erp_stock_balances` | Inventory / Stage 4 | Read by inventory routes and changed through stock ledger operations | Operational stock screens are not wired to these APIs | Defined in migration 010 |
| 28 | `erp_stock_count_lines` | Inventory control / Stage 4 | Created/read during count approval | Stock-count UI currently uses browser storage | No create-table definition found |
| 29 | `erp_stock_counts` | Inventory control / Stage 4 | List/create/approve routes | Stock-count UI currently uses browser storage | No create-table definition found |
| 30 | `erp_stock_issue_lines` | Inventory / Stage 4 | Created/read during issue confirmation/cancellation | Issue voucher UI currently uses browser storage | No create-table definition found |
| 31 | `erp_stock_issues` | Inventory / Stage 4 | List/create/confirm/cancel routes | Issue voucher UI currently uses browser storage | No create-table definition found |
| 32 | `erp_stock_movements` | Inventory ledger / Stage 4 | Written by stock ledger service; list endpoint exists | Operational stock screens are not wired to these APIs | Defined in migration 010 |
| 33 | `erp_stock_return_lines` | Inventory / Stage 4 | Created/read during return confirmation | Return voucher UI currently uses browser storage | No create-table definition found |
| 34 | `erp_stock_returns` | Inventory / Stage 4 | List/create/confirm routes | Return voucher UI currently uses browser storage | No create-table definition found |
| 35 | `erp_stock_transfer_lines` | Inventory / Stage 4 | Created/read during transfer dispatch/receipt | Transfer voucher UI currently uses browser storage | No create-table definition found |
| 36 | `erp_stock_transfers` | Inventory / Stage 4 | List/create/dispatch/receive routes | Transfer voucher UI currently uses browser storage | No create-table definition found |
| 37 | `erp_store_request_lines` | Inventory / Stage 4 | Created/read/updated during request approval and issue | Request voucher UI currently uses browser storage | No create-table definition found |
| 38 | `erp_store_requests` | Inventory / Stage 4 | List/detail/create/approve/reject routes | Request voucher UI currently uses browser storage | No create-table definition found |
| 39 | `erp_stores` | Store setup / Stage 2 | Company-scoped list/create/update routes | Misc Library uses company store APIs | Defined in migration 010 |
| 40 | `erp_tax_rates` | Tax setup / Stage 2 | No source references found | No dedicated UI/API usage found | Not defined in inspected migrations |

## Stage 1 conclusion

**Read-only inventory complete; tenant-isolation assurance remains blocked.** The live catalog confirmed all requested tables, columns, types, keys, indexes, RLS flags, and policies. However, the connected role bypasses RLS, no tables FORCE RLS, and company context is not installed for every ERP query. Accounting routes now use transaction-scoped context, but the remaining ERP routes and the authentication-session bootstrap still require a reviewed non-bypass-role design. Several operational screens also still use browser-local data. No production writes or integration tests were performed.

The current code-only remediation adds the shared company transaction boundary and makes financial-position GET requests read-only; it does not alter database state or establish production tenant isolation. Review the live schema report and verify the recorded branch ID against Neon Console before treating the connection as independently identified as production.

## Prioritized implementation preparation

1. Use the audited production catalog as schema evidence; reconcile its 28 tables without tracked create-table migrations before preparing migration files.
2. Design a single-client transaction boundary that derives `company_id` from authenticated membership, sets transaction-scoped tenant context, and covers every ERP query.
3. Plan a restricted non-owner runtime role with `NOBYPASSRLS` and correct table ownership/grants. Any production role, grant, or policy change requires separate explicit approval; none is proposed for execution here.
4. Financial-position account seeding is now an explicit authorized write; continue extending the transaction boundary to remaining ERP routes.
5. Integrate existing operational APIs into the frontend in dependency order; preserve separate Super Admin and Company authentication and stop using browser storage as the source of truth for transactions.
6. Do not run production migrations, sample writes, endpoint tests, or transaction tests. Code-only preparation may proceed after review; database-backed testing requires an approved non-production target.

## Operations requiring separate explicit approval

- Applying any migration or preparing/executing a production migration ledger baseline.
- Creating or altering production tables, columns, constraints, indexes, RLS flags, or policies.
- Creating/modifying database roles, memberships, grants, or revokes.
- Running seeds, inserting sample data, or creating/updating/deleting production transactions.
- Testing application endpoints that can write. Financial-position GET handlers are code-only read-only now, but their authentication middleware updates session activity; they were not invoked against production.
- Deploying any database change.

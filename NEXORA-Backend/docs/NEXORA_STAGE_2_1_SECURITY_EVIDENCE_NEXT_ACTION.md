# NEXORA Stage 2.1 — Security Evidence Next Action

Date: 2026-12-27

## Status

**BLOCKED / INCOMPLETE — read-only investigation only**

No database changes, migrations, role/grant changes, RLS/policy changes, or application ERP implementation were performed.

## Repository finding

The current workspace does not contain the prior Stage 1/Stage 2 `docs/` directory or root Stage reports referenced by the master prompt. They are not available for comparison, so a prior Stage 2.1 completion cannot be confirmed from repository evidence.

## Evidence gathered

### Database identity

- Production and test connections verified on separate Neon branches.
- Both production and test `sslmode=verify-full` probes connected.
- Production role: non-superuser, `BYPASSRLS=true`.
- Test role: non-superuser, `BYPASSRLS=false`.
- Exact branch/endpoint IDs were queried but are not repeated in this report.

### RLS expression audit

The public RLS policy expressions were catalog-inspected.

- 16 public tenant policies use `app.current_company_id` tenant comparisons, or a membership-derived `users` policy.
- `permissions_catalog_read` uses `USING (true)` and `WITH CHECK (false)`.
- ERP tables inspected in prior/current catalog work have RLS disabled and no policies.
- `companies` is RLS disabled.
- All existing tenant policies are cataloged for `{public}` and `ALL`, but policy expression correctness, table-owner/FORCE-RLS behavior and runtime two-company tests are not complete.

### Privilege audit

- `nexora_company_app` is not superuser, not login, not `BYPASSRLS`, and has public schema usage.
- It has no `nexora_super_admin` schema usage.
- Read-only `pg_class`/`has_table_privilege` inspection found broad table SELECT/INSERT/UPDATE/DELETE privileges in public, including company, ERP and password/security tables.
- No sequence privileges were found in the focused `has_sequence_privilege` query.
- Function and default-privilege audits are NOT VERIFIED.
- Full grants/sequence/function/default privilege evidence for all roles remains incomplete.

### ERP foreign-key ownership audit

All known 13 child tables were inspected for named constraints.

Composite tenant-safe parent constraints were verified for:

- `erp_document_lines(document_id)` → `erp_documents(company_id, id)`
- `erp_journal_entry_lines(journal_entry_id)` → `erp_journal_entries(company_id, id)`
- `erp_sales_lines(sale_id)` → `erp_sales(company_id, id)`

No corresponding composite `(company_id, parent_id)` foreign key was found in the focused catalog output for:

- goods receipt lines → goods receipts
- item consumption lines → item consumptions
- payment allocations → payments
- purchase order lines → purchase orders
- stock adjustment/count/issue/return/transfer/request lines → their parents

This finding needs exact per-constraint export and data safety review before any schema change.

### Backend tenant ownership audit

Source inspection confirms existing backend code sets `app.current_company_id` in selected routes/services using parameterized `set_config`, and the shared company context utility uses a checked-out client.

This is incomplete because:

- not every protected ERP transaction was audited;
- there is no evidence all routes set tenant context consistently;
- pool/session-context leak tests and two-company runtime tests are incomplete;
- route authorization/permission coverage is not proven.

## Missing Stage 2.1 evidence

1. Complete table/sequence/function/default privilege export for relevant roles.
2. Policy expression review including table ownership and FORCE RLS.
3. Exact remaining ERP parent foreign keys and tenant-safe uniqueness prerequisites.
4. Backend route-by-route tenant context and ownership audit.
5. Least-privilege company application-role design.
6. Actual non-bypass two-company runtime tests.
7. Migration/checksum/advisory-lock evidence and explicit test-branch guard.

## Next action

Complete the missing read-only evidence only:

1. Export role membership and table/sequence/function/default privileges.
2. Export exact policy expressions and table ownership/FORCE RLS.
3. Export every ERP parent/reference FK and identify missing composite tenant keys.
4. Inventory backend ERP routes and classify whether tenant context is set on the same checked-out client.
5. Prepare—not apply—a least-privilege role design and test plan.

After this evidence exists, the next approval gate can review Stage 3 design. Do not proceed to ERP implementation or Stage 3 execution.

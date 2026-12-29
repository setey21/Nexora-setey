# Production Database Read-Only Schema Audit

Audit date: 2026-12-28T04:52:46.000Z

## Scope and connection safety

- Connected through the configured `DATABASE_URL` using the existing PostgreSQL TLS helper (`sslmode=verify-full`, certificate verification enabled).
- The connection startup option set `default_transaction_read_only=on`; PostgreSQL reported both `transaction_read_only=on` and `default_transaction_read_only=on` before metadata collection.
- Every SQL statement issued by this audit was checked locally to begin with `SELECT`. No application endpoint, migration, DML, DDL, grant, revoke, or seed script was run.
- Read-only inspection does not test tenant isolation or prove that the application can safely write.
- The local backend environment reports `NODE_ENV=development` and contains both `DATABASE_URL` and `TEST_DATABASE_URL`; this audit explicitly used `DATABASE_URL` and did not connect to the test URL.

## Audit summary

- **70** relations/sequences: 60 in `public` (59 tables and one sequence) and 10 tables in `nexora_super_admin`.
- **761** columns, **837** constraints (including PostgreSQL not-null constraints), and **194** indexes.
- **69** base tables: **56** have RLS enabled, **0** have FORCE RLS, and **56** policies are present.
- All **40** requested tables exist in `public`; all 39 `erp_*` tables and `departments` have RLS enabled, FORCE RLS disabled, and one tenant policy each.
- **13** numbered migration files exist locally; the database has no `public.nexora_migration_history` ledger.

## Current connection identity

- Database: `neondb`
- Login/session role: `neondb_owner`
- Effective role: `neondb_owner`
- Login role superuser: **false**; BYPASSRLS: **true**
- Effective role superuser: **false**; BYPASSRLS: **true**
- Neon project ID: `late-bonus-67970419`
- Neon branch ID: `br-shiny-frog-bnvkquy1`
- Expected production branch ID configured locally: **false**
- Expected project ID configured locally: **false**
- Branch designation is not independently proven when the expected production branch/project IDs are absent; the user identified the configured `DATABASE_URL` as production.

## Database objects

Found **70** relations/sequences across the two requested schemas: **60** in public and **10** in nexora_super_admin.

| Schema | Object | Type | Owner |
|---|---|---|---|
| `nexora_super_admin` | `erp_parties` | table | `neondb_owner` |
| `nexora_super_admin` | `platform_settings` | table | `neondb_owner` |
| `nexora_super_admin` | `super_admin_audit_logs` | table | `neondb_owner` |
| `nexora_super_admin` | `super_admin_password_reset_challenges` | table | `neondb_owner` |
| `nexora_super_admin` | `super_admin_permissions` | table | `neondb_owner` |
| `nexora_super_admin` | `super_admin_role_assignments` | table | `neondb_owner` |
| `nexora_super_admin` | `super_admin_role_permissions` | table | `neondb_owner` |
| `nexora_super_admin` | `super_admin_roles` | table | `neondb_owner` |
| `nexora_super_admin` | `super_admin_sessions` | table | `neondb_owner` |
| `nexora_super_admin` | `super_admins` | table | `neondb_owner` |
| `public` | `branches` | table | `neondb_owner` |
| `public` | `business_partners` | table | `neondb_owner` |
| `public` | `companies` | table | `neondb_owner` |
| `public` | `company_audit_logs` | table | `neondb_owner` |
| `public` | `company_backup_jobs` | table | `neondb_owner` |
| `public` | `company_general_settings` | table | `neondb_owner` |
| `public` | `company_memberships` | table | `neondb_owner` |
| `public` | `company_module_settings` | table | `neondb_owner` |
| `public` | `company_notification_settings` | table | `neondb_owner` |
| `public` | `company_password_history` | table | `neondb_owner` |
| `public` | `company_password_reset_challenges` | table | `neondb_owner` |
| `public` | `company_preferences` | table | `neondb_owner` |
| `public` | `company_security_policies` | table | `neondb_owner` |
| `public` | `departments` | table | `neondb_owner` |
| `public` | `erp_account_balances` | table | `neondb_owner` |
| `public` | `erp_bank_accounts` | table | `neondb_owner` |
| `public` | `erp_chart_of_accounts` | table | `neondb_owner` |
| `public` | `erp_document_lines` | table | `neondb_owner` |
| `public` | `erp_document_sequences` | table | `neondb_owner` |
| `public` | `erp_documents` | table | `neondb_owner` |
| `public` | `erp_fiscal_periods` | table | `neondb_owner` |
| `public` | `erp_goods_receipt_lines` | table | `neondb_owner` |
| `public` | `erp_goods_receipts` | table | `neondb_owner` |
| `public` | `erp_item_batches` | table | `neondb_owner` |
| `public` | `erp_item_consumption_lines` | table | `neondb_owner` |
| `public` | `erp_item_consumptions` | table | `neondb_owner` |
| `public` | `erp_item_serial_numbers` | table | `neondb_owner` |
| `public` | `erp_items` | table | `neondb_owner` |
| `public` | `erp_journal_entries` | table | `neondb_owner` |
| `public` | `erp_journal_entry_lines` | table | `neondb_owner` |
| `public` | `erp_parties` | table | `neondb_owner` |
| `public` | `erp_payment_allocations` | table | `neondb_owner` |
| `public` | `erp_payments` | table | `neondb_owner` |
| `public` | `erp_purchase_order_lines` | table | `neondb_owner` |
| `public` | `erp_purchase_orders` | table | `neondb_owner` |
| `public` | `erp_sales` | table | `neondb_owner` |
| `public` | `erp_sales_lines` | table | `neondb_owner` |
| `public` | `erp_stock_adjustment_lines` | table | `neondb_owner` |
| `public` | `erp_stock_adjustments` | table | `neondb_owner` |
| `public` | `erp_stock_balances` | table | `neondb_owner` |
| `public` | `erp_stock_count_lines` | table | `neondb_owner` |
| `public` | `erp_stock_counts` | table | `neondb_owner` |
| `public` | `erp_stock_issue_lines` | table | `neondb_owner` |
| `public` | `erp_stock_issues` | table | `neondb_owner` |
| `public` | `erp_stock_movements` | table | `neondb_owner` |
| `public` | `erp_stock_return_lines` | table | `neondb_owner` |
| `public` | `erp_stock_returns` | table | `neondb_owner` |
| `public` | `erp_stock_transfer_lines` | table | `neondb_owner` |
| `public` | `erp_stock_transfers` | table | `neondb_owner` |
| `public` | `erp_store_request_lines` | table | `neondb_owner` |
| `public` | `erp_store_requests` | table | `neondb_owner` |
| `public` | `erp_stores` | table | `neondb_owner` |
| `public` | `erp_tax_rates` | table | `neondb_owner` |
| `public` | `membership_roles` | table | `neondb_owner` |
| `public` | `nexora_company_code_seq` | sequence | `neondb_owner` |
| `public` | `permissions` | table | `neondb_owner` |
| `public` | `role_permissions` | table | `neondb_owner` |
| `public` | `roles` | table | `neondb_owner` |
| `public` | `user_sessions` | table | `neondb_owner` |
| `public` | `users` | table | `neondb_owner` |

## Complete column inventory

### `nexora_super_admin.erp_parties`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `party_type` | `character varying(20)` | no | - | - |
| 4 | `code` | `character varying(100)` | yes | - | - |
| 5 | `name` | `character varying(255)` | no | - | - |
| 6 | `data` | `jsonb` | no | `'{}'::jsonb` | - |
| 7 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 8 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 9 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `nexora_super_admin.platform_settings`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `smallint` | no | `1` | - |
| 2 | `platform_name` | `character varying(120)` | no | `'NEXORA Platform'::character varying` | - |
| 3 | `support_email` | `character varying(255)` | yes | - | - |
| 4 | `support_phone` | `character varying(40)` | yes | - | - |
| 5 | `website` | `character varying(255)` | yes | - | - |
| 6 | `updated_by` | `uuid` | yes | - | - |
| 7 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 8 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `nexora_super_admin.super_admin_audit_logs`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `super_admin_id` | `uuid` | yes | - | - |
| 3 | `business_id` | `uuid` | yes | - | - |
| 4 | `action` | `character varying(120)` | no | - | - |
| 5 | `module` | `character varying(100)` | no | - | - |
| 6 | `target_type` | `character varying(100)` | yes | - | - |
| 7 | `target_id` | `uuid` | yes | - | - |
| 8 | `description` | `text` | yes | - | - |
| 9 | `ip_address` | `inet` | yes | - | - |
| 10 | `user_agent` | `text` | yes | - | - |
| 11 | `metadata` | `jsonb` | no | `'{}'::jsonb` | - |
| 12 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `nexora_super_admin.super_admin_password_reset_challenges`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `super_admin_id` | `uuid` | no | - | - |
| 3 | `token_hash` | `text` | no | - | - |
| 4 | `expires_at` | `timestamp with time zone` | no | - | - |
| 5 | `used_at` | `timestamp with time zone` | yes | - | - |
| 6 | `revoked_at` | `timestamp with time zone` | yes | - | - |
| 7 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `nexora_super_admin.super_admin_permissions`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `permission_code` | `character varying(120)` | no | - | - |
| 3 | `permission_name` | `character varying(150)` | no | - | - |
| 4 | `module` | `character varying(80)` | no | - | - |
| 5 | `description` | `text` | yes | - | - |
| 6 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `nexora_super_admin.super_admin_role_assignments`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `super_admin_id` | `uuid` | no | - | - |
| 3 | `role_id` | `uuid` | no | - | - |
| 4 | `assigned_by` | `uuid` | yes | - | - |
| 5 | `assigned_at` | `timestamp with time zone` | no | `now()` | - |
| 6 | `expires_at` | `timestamp with time zone` | yes | - | - |

### `nexora_super_admin.super_admin_role_permissions`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `role_id` | `uuid` | no | - | - |
| 3 | `permission_id` | `uuid` | no | - | - |
| 4 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `nexora_super_admin.super_admin_roles`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `role_code` | `character varying(80)` | no | - | - |
| 3 | `role_name` | `character varying(150)` | no | - | - |
| 4 | `description` | `text` | yes | - | - |
| 5 | `is_system_role` | `boolean` | no | `false` | - |
| 6 | `is_active` | `boolean` | no | `true` | - |
| 7 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 8 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `nexora_super_admin.super_admin_sessions`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `super_admin_id` | `uuid` | no | - | - |
| 3 | `token_hash` | `text` | no | - | - |
| 4 | `ip_address` | `inet` | yes | - | - |
| 5 | `user_agent` | `text` | yes | - | - |
| 6 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 7 | `last_activity_at` | `timestamp with time zone` | no | `now()` | - |
| 8 | `expires_at` | `timestamp with time zone` | no | - | - |
| 9 | `revoked_at` | `timestamp with time zone` | yes | - | - |
| 10 | `revoked_reason` | `text` | yes | - | - |

### `nexora_super_admin.super_admins`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `full_name` | `character varying(200)` | no | - | - |
| 3 | `username` | `character varying(100)` | no | - | - |
| 4 | `email` | `character varying(255)` | no | - | - |
| 5 | `password_hash` | `text` | no | - | - |
| 6 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 7 | `is_active` | `boolean` | no | `true` | - |
| 8 | `must_change_password` | `boolean` | no | `false` | - |
| 9 | `failed_login_attempts` | `integer` | no | `0` | - |
| 10 | `locked_until` | `timestamp with time zone` | yes | - | - |
| 11 | `password_changed_at` | `timestamp with time zone` | yes | - | - |
| 12 | `last_login_at` | `timestamp with time zone` | yes | - | - |
| 13 | `created_by` | `uuid` | yes | - | - |
| 14 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 15 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.branches`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `branch_code` | `character varying(60)` | no | - | - |
| 4 | `branch_name` | `character varying(180)` | no | - | - |
| 5 | `email` | `character varying(255)` | yes | - | - |
| 6 | `phone` | `character varying(40)` | yes | - | - |
| 7 | `country` | `character varying(100)` | yes | - | - |
| 8 | `region` | `character varying(120)` | yes | - | - |
| 9 | `city` | `character varying(120)` | yes | - | - |
| 10 | `address` | `text` | yes | - | - |
| 11 | `is_head_office` | `boolean` | no | `false` | - |
| 12 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 13 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 14 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.business_partners`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `partner_code` | `character varying(60)` | no | - | - |
| 4 | `partner_name` | `character varying(200)` | no | - | - |
| 5 | `partner_type` | `character varying(20)` | no | - | - |
| 6 | `contact_person` | `character varying(150)` | yes | - | - |
| 7 | `email` | `character varying(150)` | yes | - | - |
| 8 | `phone` | `character varying(40)` | yes | - | - |
| 9 | `tin_number` | `character varying(60)` | yes | - | - |
| 10 | `registration_number` | `character varying(100)` | yes | - | - |
| 11 | `country` | `character varying(100)` | no | `'Ethiopia'::character varying` | - |
| 12 | `region` | `character varying(100)` | yes | - | - |
| 13 | `city` | `character varying(100)` | yes | - | - |
| 14 | `address` | `text` | yes | - | - |
| 15 | `credit_limit` | `numeric(18,2)` | no | `0` | - |
| 16 | `payment_terms_days` | `integer` | no | `0` | - |
| 17 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 18 | `notes` | `text` | yes | - | - |
| 19 | `metadata` | `jsonb` | no | `'{}'::jsonb` | - |
| 20 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 21 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.companies`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_code` | `character varying(50)` | no | - | - |
| 3 | `company_name` | `character varying(200)` | no | - | - |
| 4 | `legal_name` | `character varying(250)` | yes | - | - |
| 5 | `registration_number` | `character varying(100)` | yes | - | - |
| 6 | `tin_number` | `character varying(100)` | yes | - | - |
| 7 | `business_type` | `character varying(100)` | no | - | - |
| 8 | `industry` | `character varying(120)` | yes | - | - |
| 9 | `email` | `character varying(255)` | yes | - | - |
| 10 | `phone` | `character varying(30)` | yes | - | - |
| 11 | `website` | `character varying(255)` | yes | - | - |
| 12 | `country` | `character varying(100)` | no | `'Ethiopia'::character varying` | - |
| 13 | `region` | `character varying(100)` | yes | - | - |
| 14 | `city` | `character varying(100)` | yes | - | - |
| 15 | `address` | `text` | yes | - | - |
| 16 | `logo_url` | `text` | yes | - | - |
| 17 | `subscription_plan` | `character varying(50)` | no | `'FREE'::character varying` | - |
| 18 | `subscription_start_date` | `timestamp with time zone` | yes | - | - |
| 19 | `subscription_expiry_date` | `timestamp with time zone` | yes | - | - |
| 20 | `subscription_status` | `character varying(30)` | no | `'TRIAL'::character varying` | - |
| 21 | `status` | `character varying(30)` | no | `'ACTIVE'::character varying` | - |
| 22 | `registered_by_super_admin_id` | `uuid` | yes | - | - |
| 23 | `approved_by_super_admin_id` | `uuid` | yes | - | - |
| 24 | `approved_at` | `timestamp with time zone` | yes | - | - |
| 25 | `suspended_by_super_admin_id` | `uuid` | yes | - | - |
| 26 | `suspended_at` | `timestamp with time zone` | yes | - | - |
| 27 | `suspension_reason` | `text` | yes | - | - |
| 28 | `notes` | `text` | yes | - | - |
| 29 | `metadata` | `jsonb` | no | `'{}'::jsonb` | - |
| 30 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 31 | `updated_at` | `timestamp with time zone` | no | `now()` | - |
| 32 | `verification_code_hash` | `text` | yes | - | - |
| 33 | `verification_code_ciphertext` | `text` | yes | - | - |
| 34 | `verification_code_iv` | `text` | yes | - | - |
| 35 | `verification_code_auth_tag` | `text` | yes | - | - |
| 36 | `verification_code_expires_at` | `timestamp with time zone` | yes | - | - |
| 37 | `verification_code_status` | `character varying(20)` | yes | - | - |
| 38 | `verification_code_generated_at` | `timestamp with time zone` | yes | - | - |
| 39 | `verification_code_verified_at` | `timestamp with time zone` | yes | - | - |
| 40 | `verification_code_attempts` | `integer` | no | `0` | - |

### `public.company_audit_logs`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `membership_id` | `uuid` | yes | - | - |
| 4 | `action_key` | `character varying(150)` | no | - | - |
| 5 | `module_key` | `character varying(100)` | no | - | - |
| 6 | `entity_type` | `character varying(100)` | yes | - | - |
| 7 | `entity_id` | `uuid` | yes | - | - |
| 8 | `description` | `text` | yes | - | - |
| 9 | `old_values` | `jsonb` | yes | - | - |
| 10 | `new_values` | `jsonb` | yes | - | - |
| 11 | `ip_address` | `inet` | yes | - | - |
| 12 | `user_agent` | `text` | yes | - | - |
| 13 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `public.company_backup_jobs`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `requested_by_membership_id` | `uuid` | yes | - | - |
| 4 | `backup_type` | `character varying(30)` | no | - | - |
| 5 | `status` | `character varying(30)` | no | `'QUEUED'::character varying` | - |
| 6 | `storage_provider` | `character varying(50)` | yes | - | - |
| 7 | `storage_reference` | `text` | yes | - | - |
| 8 | `file_size_bytes` | `bigint` | yes | - | - |
| 9 | `checksum_sha256` | `character varying(64)` | yes | - | - |
| 10 | `started_at` | `timestamp with time zone` | yes | - | - |
| 11 | `completed_at` | `timestamp with time zone` | yes | - | - |
| 12 | `error_message` | `text` | yes | - | - |
| 13 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 14 | `backup_payload` | `jsonb` | yes | - | - |

### `public.company_general_settings`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `display_name` | `character varying(180)` | yes | - | - |
| 4 | `legal_name` | `character varying(180)` | yes | - | - |
| 5 | `support_email` | `character varying(255)` | yes | - | - |
| 6 | `support_phone` | `character varying(40)` | yes | - | - |
| 7 | `website` | `character varying(255)` | yes | - | - |
| 8 | `logo_url` | `text` | yes | - | - |
| 9 | `date_format` | `character varying(40)` | no | `'YYYY-MM-DD'::character varying` | - |
| 10 | `time_format` | `character varying(20)` | no | `'24H'::character varying` | - |
| 11 | `timezone` | `character varying(80)` | no | `'Africa/Addis_Ababa'::character varying` | - |
| 12 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 13 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.company_memberships`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `user_id` | `uuid` | no | - | - |
| 4 | `employee_code` | `character varying(80)` | yes | - | - |
| 5 | `job_title` | `character varying(150)` | yes | - | - |
| 6 | `department_id` | `uuid` | yes | - | - |
| 7 | `branch_id` | `uuid` | yes | - | - |
| 8 | `status` | `character varying(20)` | no | `'INVITED'::character varying` | - |
| 9 | `joined_at` | `timestamp with time zone` | yes | - | - |
| 10 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 11 | `updated_at` | `timestamp with time zone` | no | `now()` | - |
| 12 | `failed_login_attempts` | `smallint` | no | `0` | - |
| 13 | `locked_until` | `timestamp with time zone` | yes | - | - |
| 14 | `employee_id` | `uuid` | yes | - | - |

### `public.company_module_settings`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `module_key` | `character varying(100)` | no | - | - |
| 4 | `enabled` | `boolean` | no | `true` | - |
| 5 | `configuration` | `jsonb` | no | `'{}'::jsonb` | - |
| 6 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 7 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.company_notification_settings`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `email_enabled` | `boolean` | no | `true` | - |
| 4 | `in_app_enabled` | `boolean` | no | `true` | - |
| 5 | `sms_enabled` | `boolean` | no | `false` | - |
| 6 | `low_stock_alerts` | `boolean` | no | `true` | - |
| 7 | `expired_item_alerts` | `boolean` | no | `true` | - |
| 8 | `sales_notifications` | `boolean` | no | `true` | - |
| 9 | `security_alerts` | `boolean` | no | `true` | - |
| 10 | `notification_recipients` | `jsonb` | no | `'[]'::jsonb` | - |
| 11 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 12 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.company_password_history`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `user_id` | `uuid` | no | - | - |
| 4 | `password_hash` | `text` | no | - | - |
| 5 | `action_key` | `character varying(50)` | no | - | - |
| 6 | `status` | `character varying(20)` | no | `'SUCCESS'::character varying` | - |
| 7 | `performed_by_membership_id` | `uuid` | yes | - | - |
| 8 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `public.company_password_reset_challenges`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `user_id` | `uuid` | no | - | - |
| 4 | `membership_id` | `uuid` | no | - | - |
| 5 | `otp_hash` | `text` | yes | - | - |
| 6 | `otp_expires_at` | `timestamp with time zone` | yes | - | - |
| 7 | `otp_verified_at` | `timestamp with time zone` | yes | - | - |
| 8 | `reset_token_hash` | `text` | yes | - | - |
| 9 | `reset_expires_at` | `timestamp with time zone` | yes | - | - |
| 10 | `resend_available_at` | `timestamp with time zone` | yes | - | - |
| 11 | `attempts` | `smallint` | no | `0` | - |
| 12 | `used_at` | `timestamp with time zone` | yes | - | - |
| 13 | `revoked_at` | `timestamp with time zone` | yes | - | - |
| 14 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `public.company_preferences`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `default_language` | `character varying(10)` | no | `'en'::character varying` | - |
| 4 | `default_currency` | `character varying(10)` | no | `'ETB'::character varying` | - |
| 5 | `decimal_places` | `smallint` | no | `2` | - |
| 6 | `thousand_separator` | `character varying(5)` | no | `','::character varying` | - |
| 7 | `decimal_separator` | `character varying(5)` | no | `'.'::character varying` | - |
| 8 | `fiscal_year_start_month` | `smallint` | no | `1` | - |
| 9 | `negative_stock_allowed` | `boolean` | no | `false` | - |
| 10 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 11 | `updated_at` | `timestamp with time zone` | no | `now()` | - |
| 12 | `default_branch_id` | `uuid` | yes | - | - |

### `public.company_security_policies`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `minimum_password_length` | `smallint` | no | `10` | - |
| 4 | `require_uppercase` | `boolean` | no | `true` | - |
| 5 | `require_lowercase` | `boolean` | no | `true` | - |
| 6 | `require_number` | `boolean` | no | `true` | - |
| 7 | `require_special_character` | `boolean` | no | `true` | - |
| 8 | `session_timeout_minutes` | `integer` | no | `480` | - |
| 9 | `max_failed_login_attempts` | `smallint` | no | `5` | - |
| 10 | `lockout_duration_minutes` | `integer` | no | `15` | - |
| 11 | `mfa_required` | `boolean` | no | `false` | - |
| 12 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 13 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.departments`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `branch_id` | `uuid` | yes | - | - |
| 4 | `department_code` | `character varying(60)` | no | - | - |
| 5 | `department_name` | `character varying(150)` | no | - | - |
| 6 | `description` | `text` | yes | - | - |
| 7 | `manager_membership_id` | `uuid` | yes | - | - |
| 8 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 9 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 10 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_account_balances`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `account_id` | `uuid` | no | - | - |
| 4 | `fiscal_period_id` | `uuid` | yes | - | - |
| 5 | `opening_debit` | `numeric(18,4)` | no | `0` | - |
| 6 | `opening_credit` | `numeric(18,4)` | no | `0` | - |
| 7 | `period_debit` | `numeric(18,4)` | no | `0` | - |
| 8 | `period_credit` | `numeric(18,4)` | no | `0` | - |
| 9 | `closing_balance` | `numeric(18,4)` | no | `0` | - |
| 10 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_bank_accounts`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `account_name` | `character varying(150)` | no | - | - |
| 4 | `bank_name` | `character varying(150)` | no | - | - |
| 5 | `account_number` | `character varying(100)` | yes | - | - |
| 6 | `currency` | `character varying(10)` | no | `'ETB'::character varying` | - |
| 7 | `opening_balance` | `numeric(18,4)` | no | `0` | - |
| 8 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 9 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 10 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_chart_of_accounts`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `account_code` | `character varying(50)` | no | - | - |
| 4 | `account_name` | `character varying(180)` | no | - | - |
| 5 | `account_type` | `character varying(30)` | no | - | - |
| 6 | `parent_account_id` | `uuid` | yes | - | - |
| 7 | `normal_balance` | `character varying(10)` | no | - | - |
| 8 | `is_control_account` | `boolean` | no | `false` | - |
| 9 | `is_system_account` | `boolean` | no | `false` | - |
| 10 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 11 | `description` | `text` | yes | - | - |
| 12 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 13 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_document_lines`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `document_id` | `uuid` | no | - | - |
| 4 | `item_id` | `uuid` | yes | - | - |
| 5 | `quantity` | `numeric(18,4)` | no | `0` | - |
| 6 | `unit_cost` | `numeric(18,4)` | no | `0` | - |
| 7 | `total` | `numeric(18,4)` | no | `0` | - |
| 8 | `data` | `jsonb` | no | `'{}'::jsonb` | - |

### `public.erp_document_sequences`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `module_key` | `character varying(80)` | no | - | - |
| 4 | `prefix` | `character varying(30)` | no | `''::character varying` | - |
| 5 | `next_number` | `bigint` | no | `1` | - |
| 6 | `padding_length` | `smallint` | no | `6` | - |
| 7 | `financial_year` | `character varying(20)` | yes | - | - |
| 8 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_documents`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `module_key` | `character varying(50)` | no | - | - |
| 4 | `voucher_number` | `character varying(100)` | yes | - | - |
| 5 | `document_date` | `date` | no | `CURRENT_DATE` | - |
| 6 | `status` | `character varying(30)` | no | `'Pending'::character varying` | - |
| 7 | `data` | `jsonb` | no | `'{}'::jsonb` | - |
| 8 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 9 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_fiscal_periods`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `period_name` | `character varying(100)` | no | - | - |
| 4 | `start_date` | `date` | no | - | - |
| 5 | `end_date` | `date` | no | - | - |
| 6 | `status` | `character varying(20)` | no | `'OPEN'::character varying` | - |
| 7 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 8 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_goods_receipt_lines`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `receipt_id` | `uuid` | no | - | - |
| 4 | `item_id` | `uuid` | no | - | - |
| 5 | `quantity` | `numeric(18,4)` | no | - | - |
| 6 | `unit_cost` | `numeric(18,4)` | no | `0` | - |
| 7 | `batch_number` | `character varying(100)` | yes | - | - |
| 8 | `serial_number` | `character varying(150)` | yes | - | - |
| 9 | `expiry_date` | `date` | yes | - | - |
| 10 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_goods_receipts`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `purchase_order_id` | `uuid` | yes | - | - |
| 4 | `supplier_id` | `uuid` | yes | - | - |
| 5 | `store_id` | `uuid` | no | - | - |
| 6 | `receipt_number` | `character varying(100)` | no | - | - |
| 7 | `receipt_date` | `date` | no | `CURRENT_DATE` | - |
| 8 | `status` | `character varying(30)` | no | `'DRAFT'::character varying` | - |
| 9 | `notes` | `text` | yes | - | - |
| 10 | `received_by_membership_id` | `uuid` | yes | - | - |
| 11 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 12 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_item_batches`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `item_id` | `uuid` | no | - | - |
| 4 | `store_id` | `uuid` | no | - | - |
| 5 | `batch_number` | `character varying(120)` | no | - | - |
| 6 | `manufacturing_date` | `date` | yes | - | - |
| 7 | `expiry_date` | `date` | yes | - | - |
| 8 | `quantity` | `numeric(18,4)` | no | `0` | - |
| 9 | `unit_cost` | `numeric(18,4)` | no | `0` | - |
| 10 | `status` | `character varying(30)` | no | `'ACTIVE'::character varying` | - |
| 11 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 12 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_item_consumption_lines`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `consumption_id` | `uuid` | no | - | - |
| 4 | `item_id` | `uuid` | no | - | - |
| 5 | `quantity` | `numeric(18,4)` | no | - | - |
| 6 | `unit_cost` | `numeric(18,4)` | no | `0` | - |
| 7 | `notes` | `text` | yes | - | - |

### `public.erp_item_consumptions`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `consumption_number` | `character varying(100)` | no | - | - |
| 4 | `store_id` | `uuid` | no | - | - |
| 5 | `department_id` | `uuid` | yes | - | - |
| 6 | `consumption_date` | `date` | no | `CURRENT_DATE` | - |
| 7 | `consumed_by_membership_id` | `uuid` | yes | - | - |
| 8 | `purpose` | `text` | yes | - | - |
| 9 | `status` | `character varying(30)` | no | `'DRAFT'::character varying` | - |
| 10 | `approved_by_membership_id` | `uuid` | yes | - | - |
| 11 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 12 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_item_serial_numbers`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `item_id` | `uuid` | no | - | - |
| 4 | `store_id` | `uuid` | yes | - | - |
| 5 | `batch_id` | `uuid` | yes | - | - |
| 6 | `serial_number` | `character varying(150)` | no | - | - |
| 7 | `status` | `character varying(30)` | no | `'AVAILABLE'::character varying` | - |
| 8 | `purchase_date` | `date` | yes | - | - |
| 9 | `warranty_expiry_date` | `date` | yes | - | - |
| 10 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 11 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_items`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `kind` | `character varying(20)` | no | - | - |
| 4 | `code` | `character varying(100)` | yes | - | - |
| 5 | `name` | `character varying(255)` | no | - | - |
| 6 | `data` | `jsonb` | no | `'{}'::jsonb` | - |
| 7 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 8 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 9 | `updated_at` | `timestamp with time zone` | no | `now()` | - |
| 10 | `description` | `text` | yes | - | - |
| 11 | `category_name` | `character varying(100)` | yes | - | - |
| 12 | `unit_name` | `character varying(50)` | yes | - | - |
| 13 | `selling_price` | `numeric(18,2)` | yes | - | - |
| 14 | `purchase_price` | `numeric(18,2)` | yes | - | - |
| 15 | `track_inventory` | `boolean` | no | `true` | - |

### `public.erp_journal_entries`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `fiscal_period_id` | `uuid` | yes | - | - |
| 4 | `journal_number` | `character varying(100)` | no | - | - |
| 5 | `journal_date` | `date` | no | `CURRENT_DATE` | - |
| 6 | `reference_number` | `character varying(100)` | yes | - | - |
| 7 | `description` | `text` | yes | - | - |
| 8 | `source_module` | `character varying(80)` | yes | - | - |
| 9 | `source_document_id` | `uuid` | yes | - | - |
| 10 | `status` | `character varying(30)` | no | `'DRAFT'::character varying` | - |
| 11 | `total_debit` | `numeric(18,4)` | no | `0` | - |
| 12 | `total_credit` | `numeric(18,4)` | no | `0` | - |
| 13 | `created_by_membership_id` | `uuid` | yes | - | - |
| 14 | `posted_by_membership_id` | `uuid` | yes | - | - |
| 15 | `posted_at` | `timestamp with time zone` | yes | - | - |
| 16 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 17 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_journal_entry_lines`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `journal_entry_id` | `uuid` | no | - | - |
| 4 | `account_id` | `uuid` | no | - | - |
| 5 | `description` | `text` | yes | - | - |
| 6 | `debit` | `numeric(18,4)` | no | `0` | - |
| 7 | `credit` | `numeric(18,4)` | no | `0` | - |
| 8 | `party_id` | `uuid` | yes | - | - |
| 9 | `branch_id` | `uuid` | yes | - | - |
| 10 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_parties`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `party_type` | `character varying(20)` | no | - | - |
| 4 | `code` | `character varying(100)` | yes | - | - |
| 5 | `name` | `character varying(255)` | no | - | - |
| 6 | `data` | `jsonb` | no | `'{}'::jsonb` | - |
| 7 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 8 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 9 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_payment_allocations`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `payment_id` | `uuid` | no | - | - |
| 4 | `document_type` | `character varying(80)` | no | - | - |
| 5 | `document_id` | `uuid` | no | - | - |
| 6 | `allocated_amount` | `numeric(18,4)` | no | - | - |
| 7 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_payments`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `payment_number` | `character varying(100)` | no | - | - |
| 4 | `payment_type` | `character varying(30)` | no | - | - |
| 5 | `party_id` | `uuid` | yes | - | - |
| 6 | `payment_date` | `date` | no | `CURRENT_DATE` | - |
| 7 | `currency` | `character varying(10)` | no | `'ETB'::character varying` | - |
| 8 | `amount` | `numeric(18,4)` | no | - | - |
| 9 | `payment_method` | `character varying(40)` | no | - | - |
| 10 | `reference_number` | `character varying(120)` | yes | - | - |
| 11 | `bank_account_id` | `uuid` | yes | - | - |
| 12 | `status` | `character varying(30)` | no | `'DRAFT'::character varying` | - |
| 13 | `notes` | `text` | yes | - | - |
| 14 | `created_by_membership_id` | `uuid` | yes | - | - |
| 15 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 16 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_purchase_order_lines`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `purchase_order_id` | `uuid` | no | - | - |
| 4 | `item_id` | `uuid` | no | - | - |
| 5 | `quantity` | `numeric(18,4)` | no | - | - |
| 6 | `received_quantity` | `numeric(18,4)` | no | `0` | - |
| 7 | `unit_cost` | `numeric(18,4)` | no | `0` | - |
| 8 | `discount` | `numeric(18,4)` | no | `0` | - |
| 9 | `tax` | `numeric(18,4)` | no | `0` | - |
| 10 | `line_total` | `numeric(18,4)` | no | `0` | - |
| 11 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_purchase_orders`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `supplier_id` | `uuid` | yes | - | - |
| 4 | `branch_id` | `uuid` | yes | - | - |
| 5 | `store_id` | `uuid` | yes | - | - |
| 6 | `order_number` | `character varying(100)` | no | - | - |
| 7 | `order_date` | `date` | no | `CURRENT_DATE` | - |
| 8 | `expected_date` | `date` | yes | - | - |
| 9 | `status` | `character varying(30)` | no | `'DRAFT'::character varying` | - |
| 10 | `currency` | `character varying(10)` | no | `'ETB'::character varying` | - |
| 11 | `subtotal` | `numeric(18,4)` | no | `0` | - |
| 12 | `discount` | `numeric(18,4)` | no | `0` | - |
| 13 | `tax` | `numeric(18,4)` | no | `0` | - |
| 14 | `total` | `numeric(18,4)` | no | `0` | - |
| 15 | `notes` | `text` | yes | - | - |
| 16 | `created_by_membership_id` | `uuid` | yes | - | - |
| 17 | `approved_by_membership_id` | `uuid` | yes | - | - |
| 18 | `approved_at` | `timestamp with time zone` | yes | - | - |
| 19 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 20 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_sales`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `sale_type` | `character varying(20)` | no | - | - |
| 4 | `voucher_number` | `character varying(100)` | no | - | - |
| 5 | `customer_party_id` | `uuid` | yes | - | - |
| 6 | `sale_date` | `date` | no | `CURRENT_DATE` | - |
| 7 | `status` | `character varying(20)` | no | `'Pending'::character varying` | - |
| 8 | `currency` | `character varying(10)` | yes | - | - |
| 9 | `subtotal` | `numeric(18,4)` | no | `0` | - |
| 10 | `discount` | `numeric(18,4)` | no | `0` | - |
| 11 | `tax` | `numeric(18,4)` | no | `0` | - |
| 12 | `total` | `numeric(18,4)` | no | `0` | - |
| 13 | `amount_paid` | `numeric(18,4)` | no | `0` | - |
| 14 | `balance` | `numeric(18,4)` | no | `0` | - |
| 15 | `data` | `jsonb` | no | `'{}'::jsonb` | - |
| 16 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 17 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_sales_lines`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `sale_id` | `uuid` | no | - | - |
| 4 | `item_id` | `uuid` | yes | - | - |
| 5 | `quantity` | `numeric(18,4)` | no | `0` | - |
| 6 | `unit_price` | `numeric(18,4)` | no | `0` | - |
| 7 | `discount` | `numeric(18,4)` | no | `0` | - |
| 8 | `tax` | `numeric(18,4)` | no | `0` | - |
| 9 | `total` | `numeric(18,4)` | no | `0` | - |
| 10 | `data` | `jsonb` | no | `'{}'::jsonb` | - |

### `public.erp_stock_adjustment_lines`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `adjustment_id` | `uuid` | no | - | - |
| 4 | `item_id` | `uuid` | no | - | - |
| 5 | `previous_quantity` | `numeric(18,4)` | no | `0` | - |
| 6 | `adjusted_quantity` | `numeric(18,4)` | no | - | - |
| 7 | `difference_quantity` | `numeric(18,4)` | no | - | - |
| 8 | `unit_cost` | `numeric(18,4)` | no | `0` | - |
| 9 | `reason` | `text` | yes | - | - |

### `public.erp_stock_adjustments`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `adjustment_number` | `character varying(100)` | no | - | - |
| 4 | `store_id` | `uuid` | no | - | - |
| 5 | `adjustment_date` | `date` | no | `CURRENT_DATE` | - |
| 6 | `adjustment_type` | `character varying(30)` | no | - | - |
| 7 | `reason` | `text` | yes | - | - |
| 8 | `status` | `character varying(30)` | no | `'DRAFT'::character varying` | - |
| 9 | `created_by_membership_id` | `uuid` | yes | - | - |
| 10 | `approved_by_membership_id` | `uuid` | yes | - | - |
| 11 | `approved_at` | `timestamp with time zone` | yes | - | - |
| 12 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 13 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_stock_balances`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `store_id` | `uuid` | no | - | - |
| 4 | `item_id` | `uuid` | no | - | - |
| 5 | `quantity` | `numeric(18,4)` | no | `0` | - |
| 6 | `unit_cost` | `numeric(18,4)` | no | `0` | - |
| 7 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_stock_count_lines`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `count_id` | `uuid` | no | - | - |
| 4 | `item_id` | `uuid` | no | - | - |
| 5 | `system_quantity` | `numeric(18,4)` | no | `0` | - |
| 6 | `counted_quantity` | `numeric(18,4)` | yes | - | - |
| 7 | `difference_quantity` | `numeric(18,4)` | yes | - | - |
| 8 | `unit_cost` | `numeric(18,4)` | no | `0` | - |
| 9 | `notes` | `text` | yes | - | - |

### `public.erp_stock_counts`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `count_number` | `character varying(100)` | no | - | - |
| 4 | `store_id` | `uuid` | no | - | - |
| 5 | `count_date` | `date` | no | `CURRENT_DATE` | - |
| 6 | `status` | `character varying(30)` | no | `'DRAFT'::character varying` | - |
| 7 | `counted_by_membership_id` | `uuid` | yes | - | - |
| 8 | `approved_by_membership_id` | `uuid` | yes | - | - |
| 9 | `notes` | `text` | yes | - | - |
| 10 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 11 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_stock_issue_lines`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `issue_id` | `uuid` | no | - | - |
| 4 | `item_id` | `uuid` | no | - | - |
| 5 | `quantity` | `numeric(18,4)` | no | - | - |
| 6 | `unit_cost` | `numeric(18,4)` | no | `0` | - |
| 7 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_stock_issues`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `request_id` | `uuid` | yes | - | - |
| 4 | `store_id` | `uuid` | no | - | - |
| 5 | `issue_number` | `character varying(100)` | no | - | - |
| 6 | `issue_date` | `date` | no | `CURRENT_DATE` | - |
| 7 | `issued_to_membership_id` | `uuid` | yes | - | - |
| 8 | `issued_by_membership_id` | `uuid` | yes | - | - |
| 9 | `status` | `character varying(30)` | no | `'DRAFT'::character varying` | - |
| 10 | `notes` | `text` | yes | - | - |
| 11 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 12 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_stock_movements`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `store_id` | `uuid` | yes | - | - |
| 4 | `item_id` | `uuid` | no | - | - |
| 5 | `document_type` | `character varying(50)` | no | - | - |
| 6 | `document_id` | `uuid` | yes | - | - |
| 7 | `movement_type` | `character varying(20)` | no | - | - |
| 8 | `quantity_delta` | `numeric(18,4)` | no | - | - |
| 9 | `balance_after` | `numeric(18,4)` | yes | - | - |
| 10 | `unit_cost` | `numeric(18,4)` | yes | - | - |
| 11 | `movement_date` | `date` | no | `CURRENT_DATE` | - |
| 12 | `data` | `jsonb` | no | `'{}'::jsonb` | - |
| 13 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_stock_return_lines`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `return_id` | `uuid` | no | - | - |
| 4 | `item_id` | `uuid` | no | - | - |
| 5 | `quantity` | `numeric(18,4)` | no | - | - |
| 6 | `unit_cost` | `numeric(18,4)` | no | `0` | - |
| 7 | `condition_status` | `character varying(40)` | yes | - | - |
| 8 | `notes` | `text` | yes | - | - |

### `public.erp_stock_returns`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `return_number` | `character varying(100)` | no | - | - |
| 4 | `store_id` | `uuid` | no | - | - |
| 5 | `return_date` | `date` | no | `CURRENT_DATE` | - |
| 6 | `return_type` | `character varying(30)` | no | - | - |
| 7 | `reference_document_id` | `uuid` | yes | - | - |
| 8 | `returned_by_membership_id` | `uuid` | yes | - | - |
| 9 | `received_by_membership_id` | `uuid` | yes | - | - |
| 10 | `status` | `character varying(30)` | no | `'DRAFT'::character varying` | - |
| 11 | `reason` | `text` | yes | - | - |
| 12 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 13 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_stock_transfer_lines`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `transfer_id` | `uuid` | no | - | - |
| 4 | `item_id` | `uuid` | no | - | - |
| 5 | `quantity` | `numeric(18,4)` | no | - | - |
| 6 | `received_quantity` | `numeric(18,4)` | no | `0` | - |
| 7 | `unit_cost` | `numeric(18,4)` | no | `0` | - |

### `public.erp_stock_transfers`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `transfer_number` | `character varying(100)` | no | - | - |
| 4 | `source_store_id` | `uuid` | no | - | - |
| 5 | `destination_store_id` | `uuid` | no | - | - |
| 6 | `transfer_date` | `date` | no | `CURRENT_DATE` | - |
| 7 | `status` | `character varying(30)` | no | `'DRAFT'::character varying` | - |
| 8 | `requested_by_membership_id` | `uuid` | yes | - | - |
| 9 | `approved_by_membership_id` | `uuid` | yes | - | - |
| 10 | `received_by_membership_id` | `uuid` | yes | - | - |
| 11 | `notes` | `text` | yes | - | - |
| 12 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 13 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_store_request_lines`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `request_id` | `uuid` | no | - | - |
| 4 | `item_id` | `uuid` | no | - | - |
| 5 | `requested_quantity` | `numeric(18,4)` | no | - | - |
| 6 | `approved_quantity` | `numeric(18,4)` | no | `0` | - |
| 7 | `issued_quantity` | `numeric(18,4)` | no | `0` | - |
| 8 | `notes` | `text` | yes | - | - |

### `public.erp_store_requests`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `request_number` | `character varying(100)` | no | - | - |
| 4 | `requesting_branch_id` | `uuid` | yes | - | - |
| 5 | `requesting_department_id` | `uuid` | yes | - | - |
| 6 | `requested_by_membership_id` | `uuid` | yes | - | - |
| 7 | `request_date` | `date` | no | `CURRENT_DATE` | - |
| 8 | `required_date` | `date` | yes | - | - |
| 9 | `status` | `character varying(30)` | no | `'PENDING'::character varying` | - |
| 10 | `notes` | `text` | yes | - | - |
| 11 | `approved_by_membership_id` | `uuid` | yes | - | - |
| 12 | `approved_at` | `timestamp with time zone` | yes | - | - |
| 13 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 14 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_stores`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `code` | `character varying(100)` | yes | - | - |
| 4 | `name` | `character varying(255)` | no | - | - |
| 5 | `data` | `jsonb` | no | `'{}'::jsonb` | - |
| 6 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 7 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 8 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.erp_tax_rates`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `tax_code` | `character varying(50)` | no | - | - |
| 4 | `tax_name` | `character varying(120)` | no | - | - |
| 5 | `rate` | `numeric(9,4)` | no | - | - |
| 6 | `is_inclusive` | `boolean` | no | `false` | - |
| 7 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 8 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 9 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.membership_roles`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `company_id` | `uuid` | no | - | - |
| 2 | `membership_id` | `uuid` | no | - | - |
| 3 | `role_id` | `uuid` | no | - | - |
| 4 | `assigned_at` | `timestamp with time zone` | no | `now()` | - |
| 5 | `assigned_by_membership_id` | `uuid` | yes | - | - |

### `public.permissions`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `permission_key` | `character varying(150)` | no | - | - |
| 3 | `module_key` | `character varying(80)` | no | - | - |
| 4 | `action_key` | `character varying(80)` | no | - | - |
| 5 | `description` | `text` | yes | - | - |
| 6 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `public.role_permissions`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `company_id` | `uuid` | no | - | - |
| 2 | `role_id` | `uuid` | no | - | - |
| 3 | `permission_id` | `uuid` | no | - | - |
| 4 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `public.roles`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `role_code` | `character varying(80)` | no | - | - |
| 4 | `role_name` | `character varying(120)` | no | - | - |
| 5 | `description` | `text` | yes | - | - |
| 6 | `is_system_role` | `boolean` | no | `false` | - |
| 7 | `is_editable` | `boolean` | no | `true` | - |
| 8 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 9 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 10 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

### `public.user_sessions`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `company_id` | `uuid` | no | - | - |
| 3 | `membership_id` | `uuid` | no | - | - |
| 4 | `token_hash` | `text` | no | - | - |
| 5 | `ip_address` | `inet` | yes | - | - |
| 6 | `user_agent` | `text` | yes | - | - |
| 7 | `expires_at` | `timestamp with time zone` | no | - | - |
| 8 | `revoked_at` | `timestamp with time zone` | yes | - | - |
| 9 | `last_activity_at` | `timestamp with time zone` | yes | - | - |
| 10 | `created_at` | `timestamp with time zone` | no | `now()` | - |

### `public.users`

| # | Column | PostgreSQL type | Nullable | Default | Identity/generated |
|---:|---|---|---|---|---|
| 1 | `id` | `uuid` | no | `gen_random_uuid()` | - |
| 2 | `username` | `character varying(80)` | no | - | - |
| 3 | `email` | `character varying(255)` | no | - | - |
| 4 | `password_hash` | `text` | no | - | - |
| 5 | `full_name` | `character varying(180)` | no | - | - |
| 6 | `phone` | `character varying(40)` | yes | - | - |
| 7 | `profile_image_url` | `text` | yes | - | - |
| 8 | `status` | `character varying(20)` | no | `'ACTIVE'::character varying` | - |
| 9 | `email_verified_at` | `timestamp with time zone` | yes | - | - |
| 10 | `last_login_at` | `timestamp with time zone` | yes | - | - |
| 11 | `password_changed_at` | `timestamp with time zone` | yes | - | - |
| 12 | `created_at` | `timestamp with time zone` | no | `now()` | - |
| 13 | `updated_at` | `timestamp with time zone` | no | `now()` | - |

## Constraints

### `nexora_super_admin.erp_parties`

| Name | Type | Definition |
|---|---|---|
| `erp_parties_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_parties_company_id_id_key` | UNIQUE | `UNIQUE (company_id, id)` |
| `erp_parties_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_parties_company_id_party_type_code_key` | UNIQUE | `UNIQUE (company_id, party_type, code)` |
| `erp_parties_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_parties_data_not_null` | NOT NULL | `NOT NULL data` |
| `erp_parties_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_parties_name_not_null` | NOT NULL | `NOT NULL name` |
| `erp_parties_party_type_check` | CHECK | `CHECK (party_type::text = ANY (ARRAY['CUSTOMER'::character varying, 'SUPPLIER'::character varying, 'EMPLOYEE'::character varying]::text[]))` |
| `erp_parties_party_type_not_null` | NOT NULL | `NOT NULL party_type` |
| `erp_parties_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_parties_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_parties_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `nexora_super_admin.platform_settings`

| Name | Type | Definition |
|---|---|---|
| `platform_settings_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `platform_settings_id_check` | CHECK | `CHECK (id = 1)` |
| `platform_settings_id_not_null` | NOT NULL | `NOT NULL id` |
| `platform_settings_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `platform_settings_platform_name_not_null` | NOT NULL | `NOT NULL platform_name` |
| `platform_settings_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |
| `platform_settings_updated_by_fkey` | FOREIGN KEY | `FOREIGN KEY (updated_by) REFERENCES nexora_super_admin.super_admins(id) ON DELETE SET NULL` |

### `nexora_super_admin.super_admin_audit_logs`

| Name | Type | Definition |
|---|---|---|
| `super_admin_audit_logs_action_not_null` | NOT NULL | `NOT NULL action` |
| `super_admin_audit_logs_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `super_admin_audit_logs_id_not_null` | NOT NULL | `NOT NULL id` |
| `super_admin_audit_logs_metadata_not_null` | NOT NULL | `NOT NULL metadata` |
| `super_admin_audit_logs_module_not_null` | NOT NULL | `NOT NULL module` |
| `super_admin_audit_logs_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `super_admin_audit_logs_super_admin_id_fkey` | FOREIGN KEY | `FOREIGN KEY (super_admin_id) REFERENCES nexora_super_admin.super_admins(id) ON DELETE SET NULL` |

### `nexora_super_admin.super_admin_password_reset_challenges`

| Name | Type | Definition |
|---|---|---|
| `super_admin_password_reset_challenges_check` | CHECK | `CHECK (expires_at > created_at)` |
| `super_admin_password_reset_challenges_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `super_admin_password_reset_challenges_expires_at_not_null` | NOT NULL | `NOT NULL expires_at` |
| `super_admin_password_reset_challenges_id_not_null` | NOT NULL | `NOT NULL id` |
| `super_admin_password_reset_challenges_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `super_admin_password_reset_challenges_super_admin_id_fkey` | FOREIGN KEY | `FOREIGN KEY (super_admin_id) REFERENCES nexora_super_admin.super_admins(id) ON DELETE CASCADE` |
| `super_admin_password_reset_challenges_super_admin_id_not_null` | NOT NULL | `NOT NULL super_admin_id` |
| `super_admin_password_reset_challenges_token_hash_not_null` | NOT NULL | `NOT NULL token_hash` |

### `nexora_super_admin.super_admin_permissions`

| Name | Type | Definition |
|---|---|---|
| `super_admin_permissions_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `super_admin_permissions_id_not_null` | NOT NULL | `NOT NULL id` |
| `super_admin_permissions_module_not_null` | NOT NULL | `NOT NULL module` |
| `super_admin_permissions_permission_code_not_null` | NOT NULL | `NOT NULL permission_code` |
| `super_admin_permissions_permission_name_not_null` | NOT NULL | `NOT NULL permission_name` |
| `super_admin_permissions_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

### `nexora_super_admin.super_admin_role_assignments`

| Name | Type | Definition |
|---|---|---|
| `super_admin_role_assignments_assigned_at_not_null` | NOT NULL | `NOT NULL assigned_at` |
| `super_admin_role_assignments_assigned_by_fkey` | FOREIGN KEY | `FOREIGN KEY (assigned_by) REFERENCES nexora_super_admin.super_admins(id) ON DELETE SET NULL` |
| `super_admin_role_assignments_check` | CHECK | `CHECK (expires_at IS NULL OR expires_at > assigned_at)` |
| `super_admin_role_assignments_id_not_null` | NOT NULL | `NOT NULL id` |
| `super_admin_role_assignments_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `super_admin_role_assignments_role_id_fkey` | FOREIGN KEY | `FOREIGN KEY (role_id) REFERENCES nexora_super_admin.super_admin_roles(id) ON DELETE RESTRICT` |
| `super_admin_role_assignments_role_id_not_null` | NOT NULL | `NOT NULL role_id` |
| `super_admin_role_assignments_super_admin_id_fkey` | FOREIGN KEY | `FOREIGN KEY (super_admin_id) REFERENCES nexora_super_admin.super_admins(id) ON DELETE CASCADE` |
| `super_admin_role_assignments_super_admin_id_not_null` | NOT NULL | `NOT NULL super_admin_id` |
| `super_admin_role_assignments_super_admin_id_role_id_key` | UNIQUE | `UNIQUE (super_admin_id, role_id)` |

### `nexora_super_admin.super_admin_role_permissions`

| Name | Type | Definition |
|---|---|---|
| `super_admin_role_permissions_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `super_admin_role_permissions_id_not_null` | NOT NULL | `NOT NULL id` |
| `super_admin_role_permissions_permission_id_fkey` | FOREIGN KEY | `FOREIGN KEY (permission_id) REFERENCES nexora_super_admin.super_admin_permissions(id) ON DELETE CASCADE` |
| `super_admin_role_permissions_permission_id_not_null` | NOT NULL | `NOT NULL permission_id` |
| `super_admin_role_permissions_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `super_admin_role_permissions_role_id_fkey` | FOREIGN KEY | `FOREIGN KEY (role_id) REFERENCES nexora_super_admin.super_admin_roles(id) ON DELETE CASCADE` |
| `super_admin_role_permissions_role_id_not_null` | NOT NULL | `NOT NULL role_id` |
| `super_admin_role_permissions_role_id_permission_id_key` | UNIQUE | `UNIQUE (role_id, permission_id)` |

### `nexora_super_admin.super_admin_roles`

| Name | Type | Definition |
|---|---|---|
| `super_admin_roles_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `super_admin_roles_id_not_null` | NOT NULL | `NOT NULL id` |
| `super_admin_roles_is_active_not_null` | NOT NULL | `NOT NULL is_active` |
| `super_admin_roles_is_system_role_not_null` | NOT NULL | `NOT NULL is_system_role` |
| `super_admin_roles_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `super_admin_roles_role_code_not_null` | NOT NULL | `NOT NULL role_code` |
| `super_admin_roles_role_name_not_null` | NOT NULL | `NOT NULL role_name` |
| `super_admin_roles_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `nexora_super_admin.super_admin_sessions`

| Name | Type | Definition |
|---|---|---|
| `super_admin_sessions_check` | CHECK | `CHECK (expires_at > created_at)` |
| `super_admin_sessions_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `super_admin_sessions_expires_at_not_null` | NOT NULL | `NOT NULL expires_at` |
| `super_admin_sessions_id_not_null` | NOT NULL | `NOT NULL id` |
| `super_admin_sessions_last_activity_at_not_null` | NOT NULL | `NOT NULL last_activity_at` |
| `super_admin_sessions_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `super_admin_sessions_super_admin_id_fkey` | FOREIGN KEY | `FOREIGN KEY (super_admin_id) REFERENCES nexora_super_admin.super_admins(id) ON DELETE CASCADE` |
| `super_admin_sessions_super_admin_id_not_null` | NOT NULL | `NOT NULL super_admin_id` |
| `super_admin_sessions_token_hash_not_null` | NOT NULL | `NOT NULL token_hash` |

### `nexora_super_admin.super_admins`

| Name | Type | Definition |
|---|---|---|
| `super_admins_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `super_admins_created_by_fkey` | FOREIGN KEY | `FOREIGN KEY (created_by) REFERENCES nexora_super_admin.super_admins(id) ON DELETE SET NULL` |
| `super_admins_email_not_null` | NOT NULL | `NOT NULL email` |
| `super_admins_failed_login_attempts_check` | CHECK | `CHECK (failed_login_attempts >= 0)` |
| `super_admins_failed_login_attempts_not_null` | NOT NULL | `NOT NULL failed_login_attempts` |
| `super_admins_full_name_not_null` | NOT NULL | `NOT NULL full_name` |
| `super_admins_id_not_null` | NOT NULL | `NOT NULL id` |
| `super_admins_is_active_not_null` | NOT NULL | `NOT NULL is_active` |
| `super_admins_must_change_password_not_null` | NOT NULL | `NOT NULL must_change_password` |
| `super_admins_password_hash_not_null` | NOT NULL | `NOT NULL password_hash` |
| `super_admins_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `super_admins_status_check` | CHECK | `CHECK (status::text = ANY (ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying, 'LOCKED'::character varying]::text[]))` |
| `super_admins_status_not_null` | NOT NULL | `NOT NULL status` |
| `super_admins_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |
| `super_admins_username_not_null` | NOT NULL | `NOT NULL username` |

### `public.branches`

| Name | Type | Definition |
|---|---|---|
| `branches_branch_code_not_null` | NOT NULL | `NOT NULL branch_code` |
| `branches_branch_name_not_null` | NOT NULL | `NOT NULL branch_name` |
| `branches_company_id_branch_code_key` | UNIQUE | `UNIQUE (company_id, branch_code)` |
| `branches_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `branches_company_id_id_key` | UNIQUE | `UNIQUE (company_id, id)` |
| `branches_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `branches_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `branches_id_not_null` | NOT NULL | `NOT NULL id` |
| `branches_is_head_office_not_null` | NOT NULL | `NOT NULL is_head_office` |
| `branches_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `branches_status_check` | CHECK | `CHECK (status::text = ANY (ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying]::text[]))` |
| `branches_status_not_null` | NOT NULL | `NOT NULL status` |
| `branches_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.business_partners`

| Name | Type | Definition |
|---|---|---|
| `business_partners_code_unique` | UNIQUE | `UNIQUE (company_id, partner_code)` |
| `business_partners_company_fk` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `business_partners_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `business_partners_company_id_unique` | UNIQUE | `UNIQUE (company_id, id)` |
| `business_partners_country_not_null` | NOT NULL | `NOT NULL country` |
| `business_partners_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `business_partners_credit_check` | CHECK | `CHECK (credit_limit >= 0::numeric)` |
| `business_partners_credit_limit_not_null` | NOT NULL | `NOT NULL credit_limit` |
| `business_partners_id_not_null` | NOT NULL | `NOT NULL id` |
| `business_partners_metadata_not_null` | NOT NULL | `NOT NULL metadata` |
| `business_partners_partner_code_not_null` | NOT NULL | `NOT NULL partner_code` |
| `business_partners_partner_name_not_null` | NOT NULL | `NOT NULL partner_name` |
| `business_partners_partner_type_not_null` | NOT NULL | `NOT NULL partner_type` |
| `business_partners_payment_days_check` | CHECK | `CHECK (payment_terms_days >= 0)` |
| `business_partners_payment_terms_days_not_null` | NOT NULL | `NOT NULL payment_terms_days` |
| `business_partners_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `business_partners_status_check` | CHECK | `CHECK (status::text = ANY (ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying]::text[]))` |
| `business_partners_status_not_null` | NOT NULL | `NOT NULL status` |
| `business_partners_type_check` | CHECK | `CHECK (partner_type::text = ANY (ARRAY['CUSTOMER'::character varying, 'SUPPLIER'::character varying, 'BOTH'::character varying]::text[]))` |
| `business_partners_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.companies`

| Name | Type | Definition |
|---|---|---|
| `companies_approved_by_super_admin_id_fkey` | FOREIGN KEY | `FOREIGN KEY (approved_by_super_admin_id) REFERENCES nexora_super_admin.super_admins(id) ON DELETE SET NULL` |
| `companies_business_type_not_null` | NOT NULL | `NOT NULL business_type` |
| `companies_company_code_not_null` | NOT NULL | `NOT NULL company_code` |
| `companies_company_name_not_null` | NOT NULL | `NOT NULL company_name` |
| `companies_country_not_null` | NOT NULL | `NOT NULL country` |
| `companies_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `companies_id_not_null` | NOT NULL | `NOT NULL id` |
| `companies_metadata_not_null` | NOT NULL | `NOT NULL metadata` |
| `companies_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `companies_registered_by_super_admin_id_fkey` | FOREIGN KEY | `FOREIGN KEY (registered_by_super_admin_id) REFERENCES nexora_super_admin.super_admins(id) ON DELETE SET NULL` |
| `companies_status_check` | CHECK | `CHECK (status::text = ANY (ARRAY['PENDING_REVIEW'::character varying, 'ACTIVE'::character varying, 'SUSPENDED'::character varying, 'INACTIVE'::character varying]::text[]))` |
| `companies_status_not_null` | NOT NULL | `NOT NULL status` |
| `companies_subscription_dates_check` | CHECK | `CHECK (subscription_expiry_date IS NULL OR subscription_start_date IS NULL OR subscription_expiry_date > subscription_start_date)` |
| `companies_subscription_plan_not_null` | NOT NULL | `NOT NULL subscription_plan` |
| `companies_subscription_status_check` | CHECK | `CHECK (subscription_status::text = ANY (ARRAY['TRIAL'::character varying, 'ACTIVE'::character varying, 'EXPIRED'::character varying, 'CANCELLED'::character varying, 'SUSPENDED'::character varying]::text[]))` |
| `companies_subscription_status_not_null` | NOT NULL | `NOT NULL subscription_status` |
| `companies_suspended_by_super_admin_id_fkey` | FOREIGN KEY | `FOREIGN KEY (suspended_by_super_admin_id) REFERENCES nexora_super_admin.super_admins(id) ON DELETE SET NULL` |
| `companies_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |
| `companies_verification_code_attempts_not_null` | NOT NULL | `NOT NULL verification_code_attempts` |
| `companies_verification_code_status_check` | CHECK | `CHECK (verification_code_status IS NULL OR (verification_code_status::text = ANY (ARRAY['ACTIVE'::character varying, 'VERIFIED'::character varying, 'EXPIRED'::character varying, 'REVOKED'::character varying]::text[])))` |

### `public.company_audit_logs`

| Name | Type | Definition |
|---|---|---|
| `company_audit_logs_action_key_not_null` | NOT NULL | `NOT NULL action_key` |
| `company_audit_logs_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `company_audit_logs_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `company_audit_logs_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `company_audit_logs_id_not_null` | NOT NULL | `NOT NULL id` |
| `company_audit_logs_membership_id_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (membership_id, company_id) REFERENCES company_memberships(id, company_id) ON DELETE SET NULL` |
| `company_audit_logs_module_key_not_null` | NOT NULL | `NOT NULL module_key` |
| `company_audit_logs_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

### `public.company_backup_jobs`

| Name | Type | Definition |
|---|---|---|
| `company_backup_jobs_backup_type_check` | CHECK | `CHECK (backup_type::text = ANY (ARRAY['FULL'::character varying, 'DATA_ONLY'::character varying, 'CONFIGURATION'::character varying]::text[]))` |
| `company_backup_jobs_backup_type_not_null` | NOT NULL | `NOT NULL backup_type` |
| `company_backup_jobs_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `company_backup_jobs_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `company_backup_jobs_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `company_backup_jobs_file_size_bytes_check` | CHECK | `CHECK (file_size_bytes >= 0)` |
| `company_backup_jobs_id_not_null` | NOT NULL | `NOT NULL id` |
| `company_backup_jobs_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `company_backup_jobs_requested_by_membership_id_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (requested_by_membership_id, company_id) REFERENCES company_memberships(id, company_id) ON DELETE RESTRICT` |
| `company_backup_jobs_status_check` | CHECK | `CHECK (status::text = ANY (ARRAY['QUEUED'::character varying, 'RUNNING'::character varying, 'COMPLETED'::character varying, 'FAILED'::character varying, 'CANCELLED'::character varying]::text[]))` |
| `company_backup_jobs_status_not_null` | NOT NULL | `NOT NULL status` |

### `public.company_general_settings`

| Name | Type | Definition |
|---|---|---|
| `company_general_settings_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `company_general_settings_company_id_key` | UNIQUE | `UNIQUE (company_id)` |
| `company_general_settings_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `company_general_settings_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `company_general_settings_date_format_not_null` | NOT NULL | `NOT NULL date_format` |
| `company_general_settings_id_not_null` | NOT NULL | `NOT NULL id` |
| `company_general_settings_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `company_general_settings_time_format_not_null` | NOT NULL | `NOT NULL time_format` |
| `company_general_settings_timezone_not_null` | NOT NULL | `NOT NULL timezone` |
| `company_general_settings_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.company_memberships`

| Name | Type | Definition |
|---|---|---|
| `company_memberships_company_id_employee_code_key` | UNIQUE | `UNIQUE (company_id, employee_code)` |
| `company_memberships_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `company_memberships_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `company_memberships_company_id_user_id_key` | UNIQUE | `UNIQUE (company_id, user_id)` |
| `company_memberships_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `company_memberships_failed_login_attempts_not_null` | NOT NULL | `NOT NULL failed_login_attempts` |
| `company_memberships_id_company_id_key` | UNIQUE | `UNIQUE (id, company_id)` |
| `company_memberships_id_not_null` | NOT NULL | `NOT NULL id` |
| `company_memberships_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `company_memberships_status_check` | CHECK | `CHECK (status::text = ANY (ARRAY['INVITED'::character varying, 'ACTIVE'::character varying, 'SUSPENDED'::character varying, 'TERMINATED'::character varying]::text[]))` |
| `company_memberships_status_not_null` | NOT NULL | `NOT NULL status` |
| `company_memberships_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |
| `company_memberships_user_id_fkey` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT` |
| `company_memberships_user_id_not_null` | NOT NULL | `NOT NULL user_id` |
| `memberships_branch_company_fk` | FOREIGN KEY | `FOREIGN KEY (branch_id, company_id) REFERENCES branches(id, company_id) ON DELETE RESTRICT` |
| `memberships_department_company_fk` | FOREIGN KEY | `FOREIGN KEY (department_id, company_id) REFERENCES departments(id, company_id) ON DELETE RESTRICT` |
| `memberships_employee_company_fk` | FOREIGN KEY | `FOREIGN KEY (employee_id, company_id) REFERENCES nexora_super_admin.erp_parties(id, company_id) ON DELETE SET NULL` |

### `public.company_module_settings`

| Name | Type | Definition |
|---|---|---|
| `company_module_settings_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `company_module_settings_company_id_module_key_key` | UNIQUE | `UNIQUE (company_id, module_key)` |
| `company_module_settings_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `company_module_settings_configuration_not_null` | NOT NULL | `NOT NULL configuration` |
| `company_module_settings_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `company_module_settings_enabled_not_null` | NOT NULL | `NOT NULL enabled` |
| `company_module_settings_id_not_null` | NOT NULL | `NOT NULL id` |
| `company_module_settings_module_key_not_null` | NOT NULL | `NOT NULL module_key` |
| `company_module_settings_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `company_module_settings_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.company_notification_settings`

| Name | Type | Definition |
|---|---|---|
| `company_notification_settings_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `company_notification_settings_company_id_key` | UNIQUE | `UNIQUE (company_id)` |
| `company_notification_settings_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `company_notification_settings_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `company_notification_settings_email_enabled_not_null` | NOT NULL | `NOT NULL email_enabled` |
| `company_notification_settings_expired_item_alerts_not_null` | NOT NULL | `NOT NULL expired_item_alerts` |
| `company_notification_settings_id_not_null` | NOT NULL | `NOT NULL id` |
| `company_notification_settings_in_app_enabled_not_null` | NOT NULL | `NOT NULL in_app_enabled` |
| `company_notification_settings_low_stock_alerts_not_null` | NOT NULL | `NOT NULL low_stock_alerts` |
| `company_notification_settings_notification_recipients_not_null` | NOT NULL | `NOT NULL notification_recipients` |
| `company_notification_settings_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `company_notification_settings_sales_notifications_not_null` | NOT NULL | `NOT NULL sales_notifications` |
| `company_notification_settings_security_alerts_not_null` | NOT NULL | `NOT NULL security_alerts` |
| `company_notification_settings_sms_enabled_not_null` | NOT NULL | `NOT NULL sms_enabled` |
| `company_notification_settings_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.company_password_history`

| Name | Type | Definition |
|---|---|---|
| `company_password_history_action_key_not_null` | NOT NULL | `NOT NULL action_key` |
| `company_password_history_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE` |
| `company_password_history_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `company_password_history_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `company_password_history_id_not_null` | NOT NULL | `NOT NULL id` |
| `company_password_history_password_hash_not_null` | NOT NULL | `NOT NULL password_hash` |
| `company_password_history_performed_by_membership_id_fkey` | FOREIGN KEY | `FOREIGN KEY (performed_by_membership_id) REFERENCES company_memberships(id) ON DELETE SET NULL` |
| `company_password_history_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `company_password_history_status_not_null` | NOT NULL | `NOT NULL status` |
| `company_password_history_user_id_fkey` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| `company_password_history_user_id_not_null` | NOT NULL | `NOT NULL user_id` |

### `public.company_password_reset_challenges`

| Name | Type | Definition |
|---|---|---|
| `company_password_reset_challenges_attempts_not_null` | NOT NULL | `NOT NULL attempts` |
| `company_password_reset_challenges_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE` |
| `company_password_reset_challenges_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `company_password_reset_challenges_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `company_password_reset_challenges_id_not_null` | NOT NULL | `NOT NULL id` |
| `company_password_reset_challenges_membership_id_fkey` | FOREIGN KEY | `FOREIGN KEY (membership_id) REFERENCES company_memberships(id) ON DELETE CASCADE` |
| `company_password_reset_challenges_membership_id_not_null` | NOT NULL | `NOT NULL membership_id` |
| `company_password_reset_challenges_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `company_password_reset_challenges_user_id_fkey` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| `company_password_reset_challenges_user_id_not_null` | NOT NULL | `NOT NULL user_id` |

### `public.company_preferences`

| Name | Type | Definition |
|---|---|---|
| `company_preferences_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `company_preferences_company_id_key` | UNIQUE | `UNIQUE (company_id)` |
| `company_preferences_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `company_preferences_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `company_preferences_decimal_places_check` | CHECK | `CHECK (decimal_places >= 0 AND decimal_places <= 6)` |
| `company_preferences_decimal_places_not_null` | NOT NULL | `NOT NULL decimal_places` |
| `company_preferences_decimal_separator_not_null` | NOT NULL | `NOT NULL decimal_separator` |
| `company_preferences_default_branch_company_fk` | FOREIGN KEY | `FOREIGN KEY (company_id, default_branch_id) REFERENCES branches(company_id, id)` |
| `company_preferences_default_currency_not_null` | NOT NULL | `NOT NULL default_currency` |
| `company_preferences_default_language_not_null` | NOT NULL | `NOT NULL default_language` |
| `company_preferences_fiscal_year_start_month_check` | CHECK | `CHECK (fiscal_year_start_month >= 1 AND fiscal_year_start_month <= 12)` |
| `company_preferences_fiscal_year_start_month_not_null` | NOT NULL | `NOT NULL fiscal_year_start_month` |
| `company_preferences_id_not_null` | NOT NULL | `NOT NULL id` |
| `company_preferences_negative_stock_allowed_not_null` | NOT NULL | `NOT NULL negative_stock_allowed` |
| `company_preferences_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `company_preferences_thousand_separator_not_null` | NOT NULL | `NOT NULL thousand_separator` |
| `company_preferences_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |
| `fk_company_preferences_default_branch` | FOREIGN KEY | `FOREIGN KEY (company_id, default_branch_id) REFERENCES branches(company_id, id) ON DELETE RESTRICT` |

### `public.company_security_policies`

| Name | Type | Definition |
|---|---|---|
| `company_security_policies_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `company_security_policies_company_id_key` | UNIQUE | `UNIQUE (company_id)` |
| `company_security_policies_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `company_security_policies_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `company_security_policies_id_not_null` | NOT NULL | `NOT NULL id` |
| `company_security_policies_lockout_duration_minutes_check` | CHECK | `CHECK (lockout_duration_minutes >= 1 AND lockout_duration_minutes <= 1440)` |
| `company_security_policies_lockout_duration_minutes_not_null` | NOT NULL | `NOT NULL lockout_duration_minutes` |
| `company_security_policies_max_failed_login_attempts_check` | CHECK | `CHECK (max_failed_login_attempts >= 3 AND max_failed_login_attempts <= 20)` |
| `company_security_policies_max_failed_login_attempts_not_null` | NOT NULL | `NOT NULL max_failed_login_attempts` |
| `company_security_policies_mfa_required_not_null` | NOT NULL | `NOT NULL mfa_required` |
| `company_security_policies_minimum_password_length_check` | CHECK | `CHECK (minimum_password_length >= 8 AND minimum_password_length <= 128)` |
| `company_security_policies_minimum_password_length_not_null` | NOT NULL | `NOT NULL minimum_password_length` |
| `company_security_policies_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `company_security_policies_require_lowercase_not_null` | NOT NULL | `NOT NULL require_lowercase` |
| `company_security_policies_require_number_not_null` | NOT NULL | `NOT NULL require_number` |
| `company_security_policies_require_special_character_not_null` | NOT NULL | `NOT NULL require_special_character` |
| `company_security_policies_require_uppercase_not_null` | NOT NULL | `NOT NULL require_uppercase` |
| `company_security_policies_session_timeout_minutes_check` | CHECK | `CHECK (session_timeout_minutes >= 5 AND session_timeout_minutes <= 10080)` |
| `company_security_policies_session_timeout_minutes_not_null` | NOT NULL | `NOT NULL session_timeout_minutes` |
| `company_security_policies_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.departments`

| Name | Type | Definition |
|---|---|---|
| `departments_branch_id_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (branch_id, company_id) REFERENCES branches(id, company_id) ON DELETE RESTRICT` |
| `departments_company_id_department_code_key` | UNIQUE | `UNIQUE (company_id, department_code)` |
| `departments_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `departments_company_id_id_key` | UNIQUE | `UNIQUE (company_id, id)` |
| `departments_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `departments_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `departments_department_code_not_null` | NOT NULL | `NOT NULL department_code` |
| `departments_department_name_not_null` | NOT NULL | `NOT NULL department_name` |
| `departments_id_not_null` | NOT NULL | `NOT NULL id` |
| `departments_manager_company_fk` | FOREIGN KEY | `FOREIGN KEY (manager_membership_id, company_id) REFERENCES company_memberships(id, company_id) ON DELETE SET NULL` |
| `departments_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `departments_status_check` | CHECK | `CHECK (status::text = ANY (ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying]::text[]))` |
| `departments_status_not_null` | NOT NULL | `NOT NULL status` |
| `departments_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_account_balances`

| Name | Type | Definition |
|---|---|---|
| `erp_account_balances_account_id_not_null` | NOT NULL | `NOT NULL account_id` |
| `erp_account_balances_closing_balance_not_null` | NOT NULL | `NOT NULL closing_balance` |
| `erp_account_balances_company_id_account_id_fiscal_period_id_key` | UNIQUE | `UNIQUE (company_id, account_id, fiscal_period_id)` |
| `erp_account_balances_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_account_balances_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_account_balances_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_account_balances_opening_credit_not_null` | NOT NULL | `NOT NULL opening_credit` |
| `erp_account_balances_opening_debit_not_null` | NOT NULL | `NOT NULL opening_debit` |
| `erp_account_balances_period_credit_not_null` | NOT NULL | `NOT NULL period_credit` |
| `erp_account_balances_period_debit_not_null` | NOT NULL | `NOT NULL period_debit` |
| `erp_account_balances_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_account_balances_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_bank_accounts`

| Name | Type | Definition |
|---|---|---|
| `erp_bank_accounts_account_name_not_null` | NOT NULL | `NOT NULL account_name` |
| `erp_bank_accounts_bank_name_not_null` | NOT NULL | `NOT NULL bank_name` |
| `erp_bank_accounts_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_bank_accounts_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_bank_accounts_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_bank_accounts_currency_not_null` | NOT NULL | `NOT NULL currency` |
| `erp_bank_accounts_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_bank_accounts_opening_balance_not_null` | NOT NULL | `NOT NULL opening_balance` |
| `erp_bank_accounts_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_bank_accounts_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_bank_accounts_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_chart_of_accounts`

| Name | Type | Definition |
|---|---|---|
| `erp_chart_of_accounts_account_code_not_null` | NOT NULL | `NOT NULL account_code` |
| `erp_chart_of_accounts_account_name_not_null` | NOT NULL | `NOT NULL account_name` |
| `erp_chart_of_accounts_account_type_check` | CHECK | `CHECK (account_type::text = ANY (ARRAY['ASSET'::character varying, 'LIABILITY'::character varying, 'EQUITY'::character varying, 'REVENUE'::character varying, 'EXPENSE'::character varying]::text[]))` |
| `erp_chart_of_accounts_account_type_not_null` | NOT NULL | `NOT NULL account_type` |
| `erp_chart_of_accounts_company_id_account_code_key` | UNIQUE | `UNIQUE (company_id, account_code)` |
| `erp_chart_of_accounts_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_chart_of_accounts_company_id_id_key` | UNIQUE | `UNIQUE (company_id, id)` |
| `erp_chart_of_accounts_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_chart_of_accounts_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_chart_of_accounts_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_chart_of_accounts_is_control_account_not_null` | NOT NULL | `NOT NULL is_control_account` |
| `erp_chart_of_accounts_is_system_account_not_null` | NOT NULL | `NOT NULL is_system_account` |
| `erp_chart_of_accounts_normal_balance_check` | CHECK | `CHECK (normal_balance::text = ANY (ARRAY['DEBIT'::character varying, 'CREDIT'::character varying]::text[]))` |
| `erp_chart_of_accounts_normal_balance_not_null` | NOT NULL | `NOT NULL normal_balance` |
| `erp_chart_of_accounts_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_chart_of_accounts_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_chart_of_accounts_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_document_lines`

| Name | Type | Definition |
|---|---|---|
| `erp_document_lines_company_id_document_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, document_id) REFERENCES erp_documents(company_id, id)` |
| `erp_document_lines_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_document_lines_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id)` |
| `erp_document_lines_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_document_lines_data_not_null` | NOT NULL | `NOT NULL data` |
| `erp_document_lines_document_id_not_null` | NOT NULL | `NOT NULL document_id` |
| `erp_document_lines_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_document_lines_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_document_lines_quantity_not_null` | NOT NULL | `NOT NULL quantity` |
| `erp_document_lines_total_not_null` | NOT NULL | `NOT NULL total` |
| `erp_document_lines_unit_cost_not_null` | NOT NULL | `NOT NULL unit_cost` |

### `public.erp_document_sequences`

| Name | Type | Definition |
|---|---|---|
| `erp_document_sequences_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE` |
| `erp_document_sequences_company_id_module_key_financial_year_key` | UNIQUE | `UNIQUE (company_id, module_key, financial_year)` |
| `erp_document_sequences_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_document_sequences_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_document_sequences_module_key_not_null` | NOT NULL | `NOT NULL module_key` |
| `erp_document_sequences_next_number_check` | CHECK | `CHECK (next_number > 0)` |
| `erp_document_sequences_next_number_not_null` | NOT NULL | `NOT NULL next_number` |
| `erp_document_sequences_padding_length_not_null` | NOT NULL | `NOT NULL padding_length` |
| `erp_document_sequences_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_document_sequences_prefix_not_null` | NOT NULL | `NOT NULL prefix` |
| `erp_document_sequences_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_documents`

| Name | Type | Definition |
|---|---|---|
| `erp_documents_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_documents_company_id_id_key` | UNIQUE | `UNIQUE (company_id, id)` |
| `erp_documents_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_documents_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_documents_data_not_null` | NOT NULL | `NOT NULL data` |
| `erp_documents_document_date_not_null` | NOT NULL | `NOT NULL document_date` |
| `erp_documents_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_documents_module_key_not_null` | NOT NULL | `NOT NULL module_key` |
| `erp_documents_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_documents_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_documents_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_fiscal_periods`

| Name | Type | Definition |
|---|---|---|
| `erp_fiscal_periods_check` | CHECK | `CHECK (end_date >= start_date)` |
| `erp_fiscal_periods_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_fiscal_periods_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_fiscal_periods_company_id_period_name_key` | UNIQUE | `UNIQUE (company_id, period_name)` |
| `erp_fiscal_periods_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_fiscal_periods_end_date_not_null` | NOT NULL | `NOT NULL end_date` |
| `erp_fiscal_periods_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_fiscal_periods_period_name_not_null` | NOT NULL | `NOT NULL period_name` |
| `erp_fiscal_periods_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_fiscal_periods_start_date_not_null` | NOT NULL | `NOT NULL start_date` |
| `erp_fiscal_periods_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_fiscal_periods_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_goods_receipt_lines`

| Name | Type | Definition |
|---|---|---|
| `erp_goods_receipt_lines_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_goods_receipt_lines_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id) ON DELETE RESTRICT` |
| `erp_goods_receipt_lines_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_goods_receipt_lines_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_goods_receipt_lines_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_goods_receipt_lines_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_goods_receipt_lines_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_goods_receipt_lines_quantity_check` | CHECK | `CHECK (quantity > 0::numeric)` |
| `erp_goods_receipt_lines_quantity_not_null` | NOT NULL | `NOT NULL quantity` |
| `erp_goods_receipt_lines_receipt_id_not_null` | NOT NULL | `NOT NULL receipt_id` |
| `erp_goods_receipt_lines_unit_cost_not_null` | NOT NULL | `NOT NULL unit_cost` |

### `public.erp_goods_receipts`

| Name | Type | Definition |
|---|---|---|
| `erp_goods_receipts_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_goods_receipts_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_goods_receipts_company_id_receipt_number_key` | UNIQUE | `UNIQUE (company_id, receipt_number)` |
| `erp_goods_receipts_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_goods_receipts_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_goods_receipts_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_goods_receipts_receipt_date_not_null` | NOT NULL | `NOT NULL receipt_date` |
| `erp_goods_receipts_receipt_number_not_null` | NOT NULL | `NOT NULL receipt_number` |
| `erp_goods_receipts_status_check` | CHECK | `CHECK (status::text = ANY (ARRAY['DRAFT'::character varying, 'CONFIRMED'::character varying, 'CANCELLED'::character varying]::text[]))` |
| `erp_goods_receipts_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_goods_receipts_store_id_not_null` | NOT NULL | `NOT NULL store_id` |
| `erp_goods_receipts_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_item_batches`

| Name | Type | Definition |
|---|---|---|
| `erp_item_batches_batch_number_not_null` | NOT NULL | `NOT NULL batch_number` |
| `erp_item_batches_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_item_batches_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id) ON DELETE RESTRICT` |
| `erp_item_batches_company_id_item_id_store_id_batch_number_key` | UNIQUE | `UNIQUE (company_id, item_id, store_id, batch_number)` |
| `erp_item_batches_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_item_batches_company_id_store_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, store_id) REFERENCES erp_stores(company_id, id) ON DELETE RESTRICT` |
| `erp_item_batches_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_item_batches_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_item_batches_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_item_batches_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_item_batches_quantity_not_null` | NOT NULL | `NOT NULL quantity` |
| `erp_item_batches_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_item_batches_store_id_not_null` | NOT NULL | `NOT NULL store_id` |
| `erp_item_batches_unit_cost_not_null` | NOT NULL | `NOT NULL unit_cost` |
| `erp_item_batches_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_item_consumption_lines`

| Name | Type | Definition |
|---|---|---|
| `erp_item_consumption_lines_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_item_consumption_lines_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id) ON DELETE RESTRICT` |
| `erp_item_consumption_lines_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_item_consumption_lines_consumption_id_not_null` | NOT NULL | `NOT NULL consumption_id` |
| `erp_item_consumption_lines_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_item_consumption_lines_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_item_consumption_lines_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_item_consumption_lines_quantity_check` | CHECK | `CHECK (quantity > 0::numeric)` |
| `erp_item_consumption_lines_quantity_not_null` | NOT NULL | `NOT NULL quantity` |
| `erp_item_consumption_lines_unit_cost_not_null` | NOT NULL | `NOT NULL unit_cost` |

### `public.erp_item_consumptions`

| Name | Type | Definition |
|---|---|---|
| `erp_item_consumptions_company_id_consumption_number_key` | UNIQUE | `UNIQUE (company_id, consumption_number)` |
| `erp_item_consumptions_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_item_consumptions_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_item_consumptions_consumption_date_not_null` | NOT NULL | `NOT NULL consumption_date` |
| `erp_item_consumptions_consumption_number_not_null` | NOT NULL | `NOT NULL consumption_number` |
| `erp_item_consumptions_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_item_consumptions_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_item_consumptions_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_item_consumptions_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_item_consumptions_store_id_not_null` | NOT NULL | `NOT NULL store_id` |
| `erp_item_consumptions_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_item_serial_numbers`

| Name | Type | Definition |
|---|---|---|
| `erp_item_serial_numbers_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_item_serial_numbers_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id) ON DELETE RESTRICT` |
| `erp_item_serial_numbers_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_item_serial_numbers_company_id_serial_number_key` | UNIQUE | `UNIQUE (company_id, serial_number)` |
| `erp_item_serial_numbers_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_item_serial_numbers_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_item_serial_numbers_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_item_serial_numbers_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_item_serial_numbers_serial_number_not_null` | NOT NULL | `NOT NULL serial_number` |
| `erp_item_serial_numbers_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_item_serial_numbers_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_items`

| Name | Type | Definition |
|---|---|---|
| `erp_items_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_items_company_id_id_key` | UNIQUE | `UNIQUE (company_id, id)` |
| `erp_items_company_id_kind_code_key` | UNIQUE | `UNIQUE (company_id, kind, code)` |
| `erp_items_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_items_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_items_data_not_null` | NOT NULL | `NOT NULL data` |
| `erp_items_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_items_kind_check` | CHECK | `CHECK (kind::text = ANY (ARRAY['ITEM'::character varying, 'PRODUCT'::character varying, 'SERVICE'::character varying]::text[]))` |
| `erp_items_kind_not_null` | NOT NULL | `NOT NULL kind` |
| `erp_items_name_not_null` | NOT NULL | `NOT NULL name` |
| `erp_items_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_items_purchase_price_nonnegative` | CHECK | `CHECK (purchase_price IS NULL OR purchase_price >= 0::numeric)` |
| `erp_items_selling_price_nonnegative` | CHECK | `CHECK (selling_price IS NULL OR selling_price >= 0::numeric)` |
| `erp_items_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_items_track_inventory_not_null` | NOT NULL | `NOT NULL track_inventory` |
| `erp_items_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_journal_entries`

| Name | Type | Definition |
|---|---|---|
| `erp_journal_entries_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_journal_entries_company_id_journal_number_key` | UNIQUE | `UNIQUE (company_id, journal_number)` |
| `erp_journal_entries_company_id_key` | UNIQUE | `UNIQUE (company_id, id)` |
| `erp_journal_entries_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_journal_entries_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_journal_entries_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_journal_entries_journal_date_not_null` | NOT NULL | `NOT NULL journal_date` |
| `erp_journal_entries_journal_number_not_null` | NOT NULL | `NOT NULL journal_number` |
| `erp_journal_entries_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_journal_entries_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_journal_entries_total_credit_check` | CHECK | `CHECK (total_credit >= 0::numeric)` |
| `erp_journal_entries_total_credit_not_null` | NOT NULL | `NOT NULL total_credit` |
| `erp_journal_entries_total_debit_check` | CHECK | `CHECK (total_debit >= 0::numeric)` |
| `erp_journal_entries_total_debit_not_null` | NOT NULL | `NOT NULL total_debit` |
| `erp_journal_entries_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_journal_entry_lines`

| Name | Type | Definition |
|---|---|---|
| `erp_journal_entry_lines_account_company_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, account_id) REFERENCES erp_chart_of_accounts(company_id, id) ON DELETE RESTRICT` |
| `erp_journal_entry_lines_account_id_not_null` | NOT NULL | `NOT NULL account_id` |
| `erp_journal_entry_lines_check` | CHECK | `CHECK (NOT (debit > 0::numeric AND credit > 0::numeric))` |
| `erp_journal_entry_lines_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_journal_entry_lines_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_journal_entry_lines_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_journal_entry_lines_credit_check` | CHECK | `CHECK (credit >= 0::numeric)` |
| `erp_journal_entry_lines_credit_not_null` | NOT NULL | `NOT NULL credit` |
| `erp_journal_entry_lines_debit_check` | CHECK | `CHECK (debit >= 0::numeric)` |
| `erp_journal_entry_lines_debit_not_null` | NOT NULL | `NOT NULL debit` |
| `erp_journal_entry_lines_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_journal_entry_lines_journal_entry_company_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, journal_entry_id) REFERENCES erp_journal_entries(company_id, id) ON DELETE RESTRICT` |
| `erp_journal_entry_lines_journal_entry_id_not_null` | NOT NULL | `NOT NULL journal_entry_id` |
| `erp_journal_entry_lines_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

### `public.erp_parties`

| Name | Type | Definition |
|---|---|---|
| `erp_parties_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_parties_company_id_id_key` | UNIQUE | `UNIQUE (company_id, id)` |
| `erp_parties_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_parties_company_id_party_type_code_key` | UNIQUE | `UNIQUE (company_id, party_type, code)` |
| `erp_parties_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_parties_data_not_null` | NOT NULL | `NOT NULL data` |
| `erp_parties_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_parties_name_not_null` | NOT NULL | `NOT NULL name` |
| `erp_parties_party_type_check` | CHECK | `CHECK (party_type::text = ANY (ARRAY['CUSTOMER'::character varying, 'SUPPLIER'::character varying, 'EMPLOYEE'::character varying]::text[]))` |
| `erp_parties_party_type_not_null` | NOT NULL | `NOT NULL party_type` |
| `erp_parties_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_parties_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_parties_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_payment_allocations`

| Name | Type | Definition |
|---|---|---|
| `erp_payment_allocations_allocated_amount_check` | CHECK | `CHECK (allocated_amount > 0::numeric)` |
| `erp_payment_allocations_allocated_amount_not_null` | NOT NULL | `NOT NULL allocated_amount` |
| `erp_payment_allocations_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_payment_allocations_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_payment_allocations_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_payment_allocations_document_id_not_null` | NOT NULL | `NOT NULL document_id` |
| `erp_payment_allocations_document_type_not_null` | NOT NULL | `NOT NULL document_type` |
| `erp_payment_allocations_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_payment_allocations_payment_id_not_null` | NOT NULL | `NOT NULL payment_id` |
| `erp_payment_allocations_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

### `public.erp_payments`

| Name | Type | Definition |
|---|---|---|
| `erp_payments_amount_check` | CHECK | `CHECK (amount > 0::numeric)` |
| `erp_payments_amount_not_null` | NOT NULL | `NOT NULL amount` |
| `erp_payments_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_payments_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_payments_company_id_payment_number_key` | UNIQUE | `UNIQUE (company_id, payment_number)` |
| `erp_payments_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_payments_currency_not_null` | NOT NULL | `NOT NULL currency` |
| `erp_payments_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_payments_payment_date_not_null` | NOT NULL | `NOT NULL payment_date` |
| `erp_payments_payment_method_not_null` | NOT NULL | `NOT NULL payment_method` |
| `erp_payments_payment_number_not_null` | NOT NULL | `NOT NULL payment_number` |
| `erp_payments_payment_type_check` | CHECK | `CHECK (payment_type::text = ANY (ARRAY['RECEIPT'::character varying, 'PAYMENT'::character varying]::text[]))` |
| `erp_payments_payment_type_not_null` | NOT NULL | `NOT NULL payment_type` |
| `erp_payments_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_payments_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_payments_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_purchase_order_lines`

| Name | Type | Definition |
|---|---|---|
| `erp_purchase_order_lines_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_purchase_order_lines_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id) ON DELETE RESTRICT` |
| `erp_purchase_order_lines_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_purchase_order_lines_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_purchase_order_lines_discount_not_null` | NOT NULL | `NOT NULL discount` |
| `erp_purchase_order_lines_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_purchase_order_lines_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_purchase_order_lines_line_total_not_null` | NOT NULL | `NOT NULL line_total` |
| `erp_purchase_order_lines_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_purchase_order_lines_purchase_order_id_not_null` | NOT NULL | `NOT NULL purchase_order_id` |
| `erp_purchase_order_lines_quantity_check` | CHECK | `CHECK (quantity > 0::numeric)` |
| `erp_purchase_order_lines_quantity_not_null` | NOT NULL | `NOT NULL quantity` |
| `erp_purchase_order_lines_quantity_positive` | CHECK | `CHECK (quantity > 0::numeric)` |
| `erp_purchase_order_lines_received_quantity_check` | CHECK | `CHECK (received_quantity >= 0::numeric)` |
| `erp_purchase_order_lines_received_quantity_not_null` | NOT NULL | `NOT NULL received_quantity` |
| `erp_purchase_order_lines_received_valid` | CHECK | `CHECK (received_quantity >= 0::numeric AND received_quantity <= quantity)` |
| `erp_purchase_order_lines_tax_not_null` | NOT NULL | `NOT NULL tax` |
| `erp_purchase_order_lines_unit_cost_not_null` | NOT NULL | `NOT NULL unit_cost` |

### `public.erp_purchase_orders`

| Name | Type | Definition |
|---|---|---|
| `erp_purchase_orders_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_purchase_orders_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_purchase_orders_company_id_order_number_key` | UNIQUE | `UNIQUE (company_id, order_number)` |
| `erp_purchase_orders_company_store_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, store_id) REFERENCES erp_stores(company_id, id) ON DELETE RESTRICT` |
| `erp_purchase_orders_company_supplier_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, supplier_id) REFERENCES nexora_super_admin.erp_parties(company_id, id) ON DELETE RESTRICT` |
| `erp_purchase_orders_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_purchase_orders_currency_not_null` | NOT NULL | `NOT NULL currency` |
| `erp_purchase_orders_discount_not_null` | NOT NULL | `NOT NULL discount` |
| `erp_purchase_orders_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_purchase_orders_order_date_not_null` | NOT NULL | `NOT NULL order_date` |
| `erp_purchase_orders_order_number_not_null` | NOT NULL | `NOT NULL order_number` |
| `erp_purchase_orders_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_purchase_orders_status_check` | CHECK | `CHECK (status::text = ANY (ARRAY['DRAFT'::character varying, 'SUBMITTED'::character varying, 'APPROVED'::character varying, 'PARTIALLY_RECEIVED'::character varying, 'RECEIVED'::character varying, 'REJECTED'::character varying, 'CANCELLED'::character varying]::text[]))` |
| `erp_purchase_orders_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_purchase_orders_subtotal_not_null` | NOT NULL | `NOT NULL subtotal` |
| `erp_purchase_orders_tax_not_null` | NOT NULL | `NOT NULL tax` |
| `erp_purchase_orders_total_not_null` | NOT NULL | `NOT NULL total` |
| `erp_purchase_orders_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_sales`

| Name | Type | Definition |
|---|---|---|
| `erp_sales_amount_paid_not_null` | NOT NULL | `NOT NULL amount_paid` |
| `erp_sales_balance_not_null` | NOT NULL | `NOT NULL balance` |
| `erp_sales_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_sales_company_id_id_key` | UNIQUE | `UNIQUE (company_id, id)` |
| `erp_sales_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_sales_company_id_voucher_number_key` | UNIQUE | `UNIQUE (company_id, voucher_number)` |
| `erp_sales_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_sales_data_not_null` | NOT NULL | `NOT NULL data` |
| `erp_sales_discount_not_null` | NOT NULL | `NOT NULL discount` |
| `erp_sales_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_sales_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_sales_sale_date_not_null` | NOT NULL | `NOT NULL sale_date` |
| `erp_sales_sale_type_check` | CHECK | `CHECK (sale_type::text = ANY (ARRAY['CASH'::character varying, 'CREDIT'::character varying]::text[]))` |
| `erp_sales_sale_type_not_null` | NOT NULL | `NOT NULL sale_type` |
| `erp_sales_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_sales_subtotal_not_null` | NOT NULL | `NOT NULL subtotal` |
| `erp_sales_tax_not_null` | NOT NULL | `NOT NULL tax` |
| `erp_sales_total_not_null` | NOT NULL | `NOT NULL total` |
| `erp_sales_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |
| `erp_sales_voucher_number_not_null` | NOT NULL | `NOT NULL voucher_number` |

### `public.erp_sales_lines`

| Name | Type | Definition |
|---|---|---|
| `erp_sales_lines_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_sales_lines_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id)` |
| `erp_sales_lines_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_sales_lines_company_id_sale_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, sale_id) REFERENCES erp_sales(company_id, id)` |
| `erp_sales_lines_data_not_null` | NOT NULL | `NOT NULL data` |
| `erp_sales_lines_discount_not_null` | NOT NULL | `NOT NULL discount` |
| `erp_sales_lines_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_sales_lines_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_sales_lines_quantity_not_null` | NOT NULL | `NOT NULL quantity` |
| `erp_sales_lines_sale_id_not_null` | NOT NULL | `NOT NULL sale_id` |
| `erp_sales_lines_tax_not_null` | NOT NULL | `NOT NULL tax` |
| `erp_sales_lines_total_not_null` | NOT NULL | `NOT NULL total` |
| `erp_sales_lines_unit_price_not_null` | NOT NULL | `NOT NULL unit_price` |

### `public.erp_stock_adjustment_lines`

| Name | Type | Definition |
|---|---|---|
| `erp_stock_adjustment_lines_adjusted_quantity_not_null` | NOT NULL | `NOT NULL adjusted_quantity` |
| `erp_stock_adjustment_lines_adjustment_id_not_null` | NOT NULL | `NOT NULL adjustment_id` |
| `erp_stock_adjustment_lines_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stock_adjustment_lines_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id) ON DELETE RESTRICT` |
| `erp_stock_adjustment_lines_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stock_adjustment_lines_difference_quantity_not_null` | NOT NULL | `NOT NULL difference_quantity` |
| `erp_stock_adjustment_lines_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stock_adjustment_lines_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_stock_adjustment_lines_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stock_adjustment_lines_previous_quantity_not_null` | NOT NULL | `NOT NULL previous_quantity` |
| `erp_stock_adjustment_lines_unit_cost_not_null` | NOT NULL | `NOT NULL unit_cost` |

### `public.erp_stock_adjustments`

| Name | Type | Definition |
|---|---|---|
| `erp_stock_adjustments_adjustment_date_not_null` | NOT NULL | `NOT NULL adjustment_date` |
| `erp_stock_adjustments_adjustment_number_not_null` | NOT NULL | `NOT NULL adjustment_number` |
| `erp_stock_adjustments_adjustment_type_not_null` | NOT NULL | `NOT NULL adjustment_type` |
| `erp_stock_adjustments_company_id_adjustment_number_key` | UNIQUE | `UNIQUE (company_id, adjustment_number)` |
| `erp_stock_adjustments_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stock_adjustments_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stock_adjustments_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_stock_adjustments_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stock_adjustments_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stock_adjustments_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_stock_adjustments_store_id_not_null` | NOT NULL | `NOT NULL store_id` |
| `erp_stock_adjustments_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_stock_balances`

| Name | Type | Definition |
|---|---|---|
| `erp_stock_balances_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stock_balances_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id)` |
| `erp_stock_balances_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stock_balances_company_id_store_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, store_id) REFERENCES erp_stores(company_id, id)` |
| `erp_stock_balances_company_id_store_id_item_id_key` | UNIQUE | `UNIQUE (company_id, store_id, item_id)` |
| `erp_stock_balances_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stock_balances_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_stock_balances_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stock_balances_quantity_not_null` | NOT NULL | `NOT NULL quantity` |
| `erp_stock_balances_store_id_not_null` | NOT NULL | `NOT NULL store_id` |
| `erp_stock_balances_unit_cost_not_null` | NOT NULL | `NOT NULL unit_cost` |
| `erp_stock_balances_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_stock_count_lines`

| Name | Type | Definition |
|---|---|---|
| `erp_stock_count_lines_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stock_count_lines_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id) ON DELETE RESTRICT` |
| `erp_stock_count_lines_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stock_count_lines_count_id_not_null` | NOT NULL | `NOT NULL count_id` |
| `erp_stock_count_lines_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stock_count_lines_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_stock_count_lines_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stock_count_lines_system_quantity_not_null` | NOT NULL | `NOT NULL system_quantity` |
| `erp_stock_count_lines_unit_cost_not_null` | NOT NULL | `NOT NULL unit_cost` |

### `public.erp_stock_counts`

| Name | Type | Definition |
|---|---|---|
| `erp_stock_counts_company_id_count_number_key` | UNIQUE | `UNIQUE (company_id, count_number)` |
| `erp_stock_counts_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stock_counts_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stock_counts_count_date_not_null` | NOT NULL | `NOT NULL count_date` |
| `erp_stock_counts_count_number_not_null` | NOT NULL | `NOT NULL count_number` |
| `erp_stock_counts_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_stock_counts_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stock_counts_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stock_counts_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_stock_counts_store_id_not_null` | NOT NULL | `NOT NULL store_id` |
| `erp_stock_counts_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_stock_issue_lines`

| Name | Type | Definition |
|---|---|---|
| `erp_stock_issue_lines_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stock_issue_lines_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id) ON DELETE RESTRICT` |
| `erp_stock_issue_lines_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stock_issue_lines_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_stock_issue_lines_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stock_issue_lines_issue_id_not_null` | NOT NULL | `NOT NULL issue_id` |
| `erp_stock_issue_lines_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_stock_issue_lines_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stock_issue_lines_quantity_check` | CHECK | `CHECK (quantity > 0::numeric)` |
| `erp_stock_issue_lines_quantity_not_null` | NOT NULL | `NOT NULL quantity` |
| `erp_stock_issue_lines_unit_cost_not_null` | NOT NULL | `NOT NULL unit_cost` |

### `public.erp_stock_issues`

| Name | Type | Definition |
|---|---|---|
| `erp_stock_issues_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stock_issues_company_id_issue_number_key` | UNIQUE | `UNIQUE (company_id, issue_number)` |
| `erp_stock_issues_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stock_issues_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_stock_issues_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stock_issues_issue_date_not_null` | NOT NULL | `NOT NULL issue_date` |
| `erp_stock_issues_issue_number_not_null` | NOT NULL | `NOT NULL issue_number` |
| `erp_stock_issues_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stock_issues_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_stock_issues_store_id_not_null` | NOT NULL | `NOT NULL store_id` |
| `erp_stock_issues_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_stock_movements`

| Name | Type | Definition |
|---|---|---|
| `erp_stock_movements_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stock_movements_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id)` |
| `erp_stock_movements_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stock_movements_company_id_store_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, store_id) REFERENCES erp_stores(company_id, id)` |
| `erp_stock_movements_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_stock_movements_data_not_null` | NOT NULL | `NOT NULL data` |
| `erp_stock_movements_document_type_not_null` | NOT NULL | `NOT NULL document_type` |
| `erp_stock_movements_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stock_movements_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_stock_movements_movement_date_not_null` | NOT NULL | `NOT NULL movement_date` |
| `erp_stock_movements_movement_type_not_null` | NOT NULL | `NOT NULL movement_type` |
| `erp_stock_movements_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stock_movements_quantity_delta_not_null` | NOT NULL | `NOT NULL quantity_delta` |

### `public.erp_stock_return_lines`

| Name | Type | Definition |
|---|---|---|
| `erp_stock_return_lines_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stock_return_lines_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id) ON DELETE RESTRICT` |
| `erp_stock_return_lines_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stock_return_lines_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stock_return_lines_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_stock_return_lines_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stock_return_lines_quantity_check` | CHECK | `CHECK (quantity > 0::numeric)` |
| `erp_stock_return_lines_quantity_not_null` | NOT NULL | `NOT NULL quantity` |
| `erp_stock_return_lines_return_id_not_null` | NOT NULL | `NOT NULL return_id` |
| `erp_stock_return_lines_unit_cost_not_null` | NOT NULL | `NOT NULL unit_cost` |

### `public.erp_stock_returns`

| Name | Type | Definition |
|---|---|---|
| `erp_stock_returns_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stock_returns_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stock_returns_company_id_return_number_key` | UNIQUE | `UNIQUE (company_id, return_number)` |
| `erp_stock_returns_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_stock_returns_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stock_returns_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stock_returns_return_date_not_null` | NOT NULL | `NOT NULL return_date` |
| `erp_stock_returns_return_number_not_null` | NOT NULL | `NOT NULL return_number` |
| `erp_stock_returns_return_type_not_null` | NOT NULL | `NOT NULL return_type` |
| `erp_stock_returns_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_stock_returns_store_id_not_null` | NOT NULL | `NOT NULL store_id` |
| `erp_stock_returns_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_stock_transfer_lines`

| Name | Type | Definition |
|---|---|---|
| `erp_stock_transfer_lines_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stock_transfer_lines_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id) ON DELETE RESTRICT` |
| `erp_stock_transfer_lines_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stock_transfer_lines_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stock_transfer_lines_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_stock_transfer_lines_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stock_transfer_lines_quantity_check` | CHECK | `CHECK (quantity > 0::numeric)` |
| `erp_stock_transfer_lines_quantity_not_null` | NOT NULL | `NOT NULL quantity` |
| `erp_stock_transfer_lines_received_quantity_check` | CHECK | `CHECK (received_quantity >= 0::numeric)` |
| `erp_stock_transfer_lines_received_quantity_not_null` | NOT NULL | `NOT NULL received_quantity` |
| `erp_stock_transfer_lines_transfer_id_not_null` | NOT NULL | `NOT NULL transfer_id` |
| `erp_stock_transfer_lines_unit_cost_not_null` | NOT NULL | `NOT NULL unit_cost` |

### `public.erp_stock_transfers`

| Name | Type | Definition |
|---|---|---|
| `erp_stock_transfers_check` | CHECK | `CHECK (source_store_id <> destination_store_id)` |
| `erp_stock_transfers_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stock_transfers_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stock_transfers_company_id_transfer_number_key` | UNIQUE | `UNIQUE (company_id, transfer_number)` |
| `erp_stock_transfers_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_stock_transfers_destination_store_id_not_null` | NOT NULL | `NOT NULL destination_store_id` |
| `erp_stock_transfers_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stock_transfers_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stock_transfers_source_store_id_not_null` | NOT NULL | `NOT NULL source_store_id` |
| `erp_stock_transfers_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_stock_transfers_transfer_date_not_null` | NOT NULL | `NOT NULL transfer_date` |
| `erp_stock_transfers_transfer_number_not_null` | NOT NULL | `NOT NULL transfer_number` |
| `erp_stock_transfers_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_store_request_lines`

| Name | Type | Definition |
|---|---|---|
| `erp_store_request_lines_approved_quantity_check` | CHECK | `CHECK (approved_quantity >= 0::numeric)` |
| `erp_store_request_lines_approved_quantity_not_null` | NOT NULL | `NOT NULL approved_quantity` |
| `erp_store_request_lines_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_store_request_lines_company_id_item_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id, item_id) REFERENCES erp_items(company_id, id) ON DELETE RESTRICT` |
| `erp_store_request_lines_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_store_request_lines_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_store_request_lines_issued_quantity_check` | CHECK | `CHECK (issued_quantity >= 0::numeric)` |
| `erp_store_request_lines_issued_quantity_not_null` | NOT NULL | `NOT NULL issued_quantity` |
| `erp_store_request_lines_item_id_not_null` | NOT NULL | `NOT NULL item_id` |
| `erp_store_request_lines_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_store_request_lines_request_id_not_null` | NOT NULL | `NOT NULL request_id` |
| `erp_store_request_lines_requested_quantity_check` | CHECK | `CHECK (requested_quantity > 0::numeric)` |
| `erp_store_request_lines_requested_quantity_not_null` | NOT NULL | `NOT NULL requested_quantity` |

### `public.erp_store_requests`

| Name | Type | Definition |
|---|---|---|
| `erp_store_requests_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_store_requests_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_store_requests_company_id_request_number_key` | UNIQUE | `UNIQUE (company_id, request_number)` |
| `erp_store_requests_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_store_requests_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_store_requests_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_store_requests_request_date_not_null` | NOT NULL | `NOT NULL request_date` |
| `erp_store_requests_request_number_not_null` | NOT NULL | `NOT NULL request_number` |
| `erp_store_requests_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_store_requests_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_stores`

| Name | Type | Definition |
|---|---|---|
| `erp_stores_company_id_code_key` | UNIQUE | `UNIQUE (company_id, code)` |
| `erp_stores_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_stores_company_id_id_key` | UNIQUE | `UNIQUE (company_id, id)` |
| `erp_stores_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_stores_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_stores_data_not_null` | NOT NULL | `NOT NULL data` |
| `erp_stores_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_stores_name_not_null` | NOT NULL | `NOT NULL name` |
| `erp_stores_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_stores_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_stores_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.erp_tax_rates`

| Name | Type | Definition |
|---|---|---|
| `erp_tax_rates_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `erp_tax_rates_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `erp_tax_rates_company_id_tax_code_key` | UNIQUE | `UNIQUE (company_id, tax_code)` |
| `erp_tax_rates_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `erp_tax_rates_id_not_null` | NOT NULL | `NOT NULL id` |
| `erp_tax_rates_is_inclusive_not_null` | NOT NULL | `NOT NULL is_inclusive` |
| `erp_tax_rates_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `erp_tax_rates_rate_check` | CHECK | `CHECK (rate >= 0::numeric AND rate <= 100::numeric)` |
| `erp_tax_rates_rate_not_null` | NOT NULL | `NOT NULL rate` |
| `erp_tax_rates_status_not_null` | NOT NULL | `NOT NULL status` |
| `erp_tax_rates_tax_code_not_null` | NOT NULL | `NOT NULL tax_code` |
| `erp_tax_rates_tax_name_not_null` | NOT NULL | `NOT NULL tax_name` |
| `erp_tax_rates_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.membership_roles`

| Name | Type | Definition |
|---|---|---|
| `membership_roles_assigned_at_not_null` | NOT NULL | `NOT NULL assigned_at` |
| `membership_roles_assigned_by_membership_id_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (assigned_by_membership_id, company_id) REFERENCES company_memberships(id, company_id) ON DELETE SET NULL` |
| `membership_roles_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `membership_roles_membership_id_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (membership_id, company_id) REFERENCES company_memberships(id, company_id) ON DELETE CASCADE` |
| `membership_roles_membership_id_not_null` | NOT NULL | `NOT NULL membership_id` |
| `membership_roles_pkey` | PRIMARY KEY | `PRIMARY KEY (company_id, membership_id, role_id)` |
| `membership_roles_role_id_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (role_id, company_id) REFERENCES roles(id, company_id) ON DELETE RESTRICT` |
| `membership_roles_role_id_not_null` | NOT NULL | `NOT NULL role_id` |

### `public.permissions`

| Name | Type | Definition |
|---|---|---|
| `permissions_action_key_not_null` | NOT NULL | `NOT NULL action_key` |
| `permissions_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `permissions_id_not_null` | NOT NULL | `NOT NULL id` |
| `permissions_module_key_not_null` | NOT NULL | `NOT NULL module_key` |
| `permissions_permission_key_key` | UNIQUE | `UNIQUE (permission_key)` |
| `permissions_permission_key_not_null` | NOT NULL | `NOT NULL permission_key` |
| `permissions_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

### `public.role_permissions`

| Name | Type | Definition |
|---|---|---|
| `role_permissions_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `role_permissions_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `role_permissions_permission_id_fkey` | FOREIGN KEY | `FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE RESTRICT` |
| `role_permissions_permission_id_not_null` | NOT NULL | `NOT NULL permission_id` |
| `role_permissions_pkey` | PRIMARY KEY | `PRIMARY KEY (company_id, role_id, permission_id)` |
| `role_permissions_role_id_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (role_id, company_id) REFERENCES roles(id, company_id) ON DELETE CASCADE` |
| `role_permissions_role_id_not_null` | NOT NULL | `NOT NULL role_id` |

### `public.roles`

| Name | Type | Definition |
|---|---|---|
| `roles_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT` |
| `roles_company_id_id_key` | UNIQUE | `UNIQUE (company_id, id)` |
| `roles_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `roles_company_id_role_code_key` | UNIQUE | `UNIQUE (company_id, role_code)` |
| `roles_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `roles_id_not_null` | NOT NULL | `NOT NULL id` |
| `roles_is_editable_not_null` | NOT NULL | `NOT NULL is_editable` |
| `roles_is_system_role_not_null` | NOT NULL | `NOT NULL is_system_role` |
| `roles_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `roles_role_code_not_null` | NOT NULL | `NOT NULL role_code` |
| `roles_role_name_not_null` | NOT NULL | `NOT NULL role_name` |
| `roles_status_check` | CHECK | `CHECK (status::text = ANY (ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying]::text[]))` |
| `roles_status_not_null` | NOT NULL | `NOT NULL status` |
| `roles_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |

### `public.user_sessions`

| Name | Type | Definition |
|---|---|---|
| `user_sessions_company_id_not_null` | NOT NULL | `NOT NULL company_id` |
| `user_sessions_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `user_sessions_expires_at_not_null` | NOT NULL | `NOT NULL expires_at` |
| `user_sessions_id_not_null` | NOT NULL | `NOT NULL id` |
| `user_sessions_membership_id_company_id_fkey` | FOREIGN KEY | `FOREIGN KEY (membership_id, company_id) REFERENCES company_memberships(id, company_id) ON DELETE CASCADE` |
| `user_sessions_membership_id_not_null` | NOT NULL | `NOT NULL membership_id` |
| `user_sessions_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `user_sessions_token_hash_key` | UNIQUE | `UNIQUE (token_hash)` |
| `user_sessions_token_hash_not_null` | NOT NULL | `NOT NULL token_hash` |

### `public.users`

| Name | Type | Definition |
|---|---|---|
| `users_created_at_not_null` | NOT NULL | `NOT NULL created_at` |
| `users_email_key` | UNIQUE | `UNIQUE (email)` |
| `users_email_not_null` | NOT NULL | `NOT NULL email` |
| `users_full_name_not_null` | NOT NULL | `NOT NULL full_name` |
| `users_id_not_null` | NOT NULL | `NOT NULL id` |
| `users_password_hash_not_null` | NOT NULL | `NOT NULL password_hash` |
| `users_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `users_status_check` | CHECK | `CHECK (status::text = ANY (ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying, 'LOCKED'::character varying]::text[]))` |
| `users_status_not_null` | NOT NULL | `NOT NULL status` |
| `users_updated_at_not_null` | NOT NULL | `NOT NULL updated_at` |
| `users_username_key` | UNIQUE | `UNIQUE (username)` |
| `users_username_not_null` | NOT NULL | `NOT NULL username` |

## Indexes

### `nexora_super_admin.erp_parties`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_parties_company_id_id_key` | false | true | true | `CREATE UNIQUE INDEX erp_parties_company_id_id_key ON nexora_super_admin.erp_parties USING btree (company_id, id)` |
| `erp_parties_company_id_party_type_code_key` | false | true | true | `CREATE UNIQUE INDEX erp_parties_company_id_party_type_code_key ON nexora_super_admin.erp_parties USING btree (company_id, party_type, code)` |
| `erp_parties_company_type_idx` | false | false | true | `CREATE INDEX erp_parties_company_type_idx ON nexora_super_admin.erp_parties USING btree (company_id, party_type)` |
| `erp_parties_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_parties_pkey ON nexora_super_admin.erp_parties USING btree (id)` |
| `idx_parties_company_type` | false | false | true | `CREATE INDEX idx_parties_company_type ON nexora_super_admin.erp_parties USING btree (company_id, party_type)` |

### `nexora_super_admin.platform_settings`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `platform_settings_pkey` | true | true | true | `CREATE UNIQUE INDEX platform_settings_pkey ON nexora_super_admin.platform_settings USING btree (id)` |

### `nexora_super_admin.super_admin_audit_logs`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `super_admin_audit_action_idx` | false | false | true | `CREATE INDEX super_admin_audit_action_idx ON nexora_super_admin.super_admin_audit_logs USING btree (action)` |
| `super_admin_audit_admin_idx` | false | false | true | `CREATE INDEX super_admin_audit_admin_idx ON nexora_super_admin.super_admin_audit_logs USING btree (super_admin_id)` |
| `super_admin_audit_business_idx` | false | false | true | `CREATE INDEX super_admin_audit_business_idx ON nexora_super_admin.super_admin_audit_logs USING btree (business_id)` |
| `super_admin_audit_created_idx` | false | false | true | `CREATE INDEX super_admin_audit_created_idx ON nexora_super_admin.super_admin_audit_logs USING btree (created_at DESC)` |
| `super_admin_audit_logs_pkey` | true | true | true | `CREATE UNIQUE INDEX super_admin_audit_logs_pkey ON nexora_super_admin.super_admin_audit_logs USING btree (id)` |

### `nexora_super_admin.super_admin_password_reset_challenges`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `super_admin_password_reset_challenges_pkey` | true | true | true | `CREATE UNIQUE INDEX super_admin_password_reset_challenges_pkey ON nexora_super_admin.super_admin_password_reset_challenges USING btree (id)` |
| `super_admin_reset_admin_idx` | false | false | true | `CREATE INDEX super_admin_reset_admin_idx ON nexora_super_admin.super_admin_password_reset_challenges USING btree (super_admin_id)` |
| `super_admin_reset_expiry_idx` | false | false | true | `CREATE INDEX super_admin_reset_expiry_idx ON nexora_super_admin.super_admin_password_reset_challenges USING btree (expires_at)` |
| `super_admin_reset_token_hash_uk` | false | true | true | `CREATE UNIQUE INDEX super_admin_reset_token_hash_uk ON nexora_super_admin.super_admin_password_reset_challenges USING btree (token_hash)` |

### `nexora_super_admin.super_admin_permissions`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `super_admin_permissions_code_lower_uk` | false | true | true | `CREATE UNIQUE INDEX super_admin_permissions_code_lower_uk ON nexora_super_admin.super_admin_permissions USING btree (lower((permission_code)::text))` |
| `super_admin_permissions_pkey` | true | true | true | `CREATE UNIQUE INDEX super_admin_permissions_pkey ON nexora_super_admin.super_admin_permissions USING btree (id)` |

### `nexora_super_admin.super_admin_role_assignments`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `super_admin_role_assignments_admin_idx` | false | false | true | `CREATE INDEX super_admin_role_assignments_admin_idx ON nexora_super_admin.super_admin_role_assignments USING btree (super_admin_id)` |
| `super_admin_role_assignments_pkey` | true | true | true | `CREATE UNIQUE INDEX super_admin_role_assignments_pkey ON nexora_super_admin.super_admin_role_assignments USING btree (id)` |
| `super_admin_role_assignments_super_admin_id_role_id_key` | false | true | true | `CREATE UNIQUE INDEX super_admin_role_assignments_super_admin_id_role_id_key ON nexora_super_admin.super_admin_role_assignments USING btree (super_admin_id, role_id)` |

### `nexora_super_admin.super_admin_role_permissions`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `super_admin_role_permissions_pkey` | true | true | true | `CREATE UNIQUE INDEX super_admin_role_permissions_pkey ON nexora_super_admin.super_admin_role_permissions USING btree (id)` |
| `super_admin_role_permissions_role_id_permission_id_key` | false | true | true | `CREATE UNIQUE INDEX super_admin_role_permissions_role_id_permission_id_key ON nexora_super_admin.super_admin_role_permissions USING btree (role_id, permission_id)` |

### `nexora_super_admin.super_admin_roles`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `super_admin_roles_code_lower_uk` | false | true | true | `CREATE UNIQUE INDEX super_admin_roles_code_lower_uk ON nexora_super_admin.super_admin_roles USING btree (lower((role_code)::text))` |
| `super_admin_roles_pkey` | true | true | true | `CREATE UNIQUE INDEX super_admin_roles_pkey ON nexora_super_admin.super_admin_roles USING btree (id)` |

### `nexora_super_admin.super_admin_sessions`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `super_admin_sessions_admin_idx` | false | false | true | `CREATE INDEX super_admin_sessions_admin_idx ON nexora_super_admin.super_admin_sessions USING btree (super_admin_id)` |
| `super_admin_sessions_expiry_idx` | false | false | true | `CREATE INDEX super_admin_sessions_expiry_idx ON nexora_super_admin.super_admin_sessions USING btree (expires_at)` |
| `super_admin_sessions_pkey` | true | true | true | `CREATE UNIQUE INDEX super_admin_sessions_pkey ON nexora_super_admin.super_admin_sessions USING btree (id)` |
| `super_admin_sessions_token_hash_uk` | false | true | true | `CREATE UNIQUE INDEX super_admin_sessions_token_hash_uk ON nexora_super_admin.super_admin_sessions USING btree (token_hash)` |

### `nexora_super_admin.super_admins`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `super_admins_email_lower_uk` | false | true | true | `CREATE UNIQUE INDEX super_admins_email_lower_uk ON nexora_super_admin.super_admins USING btree (lower((email)::text))` |
| `super_admins_pkey` | true | true | true | `CREATE UNIQUE INDEX super_admins_pkey ON nexora_super_admin.super_admins USING btree (id)` |
| `super_admins_status_idx` | false | false | true | `CREATE INDEX super_admins_status_idx ON nexora_super_admin.super_admins USING btree (status)` |
| `super_admins_username_lower_uk` | false | true | true | `CREATE UNIQUE INDEX super_admins_username_lower_uk ON nexora_super_admin.super_admins USING btree (lower((username)::text))` |

### `public.branches`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `branches_company_id_branch_code_key` | false | true | true | `CREATE UNIQUE INDEX branches_company_id_branch_code_key ON public.branches USING btree (company_id, branch_code)` |
| `branches_company_id_id_key` | false | true | true | `CREATE UNIQUE INDEX branches_company_id_id_key ON public.branches USING btree (company_id, id)` |
| `branches_pkey` | true | true | true | `CREATE UNIQUE INDEX branches_pkey ON public.branches USING btree (id)` |
| `idx_branches_company` | false | false | true | `CREATE INDEX idx_branches_company ON public.branches USING btree (company_id)` |

### `public.business_partners`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `business_partners_code_unique` | false | true | true | `CREATE UNIQUE INDEX business_partners_code_unique ON public.business_partners USING btree (company_id, partner_code)` |
| `business_partners_company_id_unique` | false | true | true | `CREATE UNIQUE INDEX business_partners_company_id_unique ON public.business_partners USING btree (company_id, id)` |
| `business_partners_pkey` | true | true | true | `CREATE UNIQUE INDEX business_partners_pkey ON public.business_partners USING btree (id)` |
| `idx_business_partners_company_type` | false | false | true | `CREATE INDEX idx_business_partners_company_type ON public.business_partners USING btree (company_id, partner_type, status)` |
| `idx_business_partners_name` | false | false | true | `CREATE INDEX idx_business_partners_name ON public.business_partners USING btree (company_id, partner_name)` |

### `public.companies`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `companies_pkey` | true | true | true | `CREATE UNIQUE INDEX companies_pkey ON public.companies USING btree (id)` |
| `companies_verification_code_hash_uk` | false | true | true | `CREATE UNIQUE INDEX companies_verification_code_hash_uk ON public.companies USING btree (verification_code_hash) WHERE (verification_code_hash IS NOT NULL)` |
| `companies_verification_code_status_idx` | false | false | true | `CREATE INDEX companies_verification_code_status_idx ON public.companies USING btree (verification_code_status)` |
| `idx_companies_created_at` | false | false | true | `CREATE INDEX idx_companies_created_at ON public.companies USING btree (created_at DESC)` |
| `idx_companies_status` | false | false | true | `CREATE INDEX idx_companies_status ON public.companies USING btree (status)` |
| `idx_companies_subscription_status` | false | false | true | `CREATE INDEX idx_companies_subscription_status ON public.companies USING btree (subscription_status)` |
| `uq_companies_company_code` | false | true | true | `CREATE UNIQUE INDEX uq_companies_company_code ON public.companies USING btree (lower((company_code)::text))` |
| `uq_companies_registration_number` | false | true | true | `CREATE UNIQUE INDEX uq_companies_registration_number ON public.companies USING btree (lower((registration_number)::text)) WHERE (registration_number IS NOT NULL)` |
| `uq_companies_tin_number` | false | true | true | `CREATE UNIQUE INDEX uq_companies_tin_number ON public.companies USING btree (lower((tin_number)::text)) WHERE (tin_number IS NOT NULL)` |

### `public.company_audit_logs`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `company_audit_logs_pkey` | true | true | true | `CREATE UNIQUE INDEX company_audit_logs_pkey ON public.company_audit_logs USING btree (id)` |
| `idx_audit_company_created` | false | false | true | `CREATE INDEX idx_audit_company_created ON public.company_audit_logs USING btree (company_id, created_at DESC)` |
| `idx_company_audit_date` | false | false | true | `CREATE INDEX idx_company_audit_date ON public.company_audit_logs USING btree (company_id, created_at DESC)` |

### `public.company_backup_jobs`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `company_backup_jobs_pkey` | true | true | true | `CREATE UNIQUE INDEX company_backup_jobs_pkey ON public.company_backup_jobs USING btree (id)` |
| `idx_backup_jobs_company_created` | false | false | true | `CREATE INDEX idx_backup_jobs_company_created ON public.company_backup_jobs USING btree (company_id, created_at DESC)` |
| `idx_backup_jobs_status` | false | false | true | `CREATE INDEX idx_backup_jobs_status ON public.company_backup_jobs USING btree (status)` |
| `idx_company_backup_date` | false | false | true | `CREATE INDEX idx_company_backup_date ON public.company_backup_jobs USING btree (company_id, created_at DESC)` |

### `public.company_general_settings`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `company_general_settings_company_id_key` | false | true | true | `CREATE UNIQUE INDEX company_general_settings_company_id_key ON public.company_general_settings USING btree (company_id)` |
| `company_general_settings_pkey` | true | true | true | `CREATE UNIQUE INDEX company_general_settings_pkey ON public.company_general_settings USING btree (id)` |

### `public.company_memberships`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `company_memberships_company_employee_unique` | false | true | true | `CREATE UNIQUE INDEX company_memberships_company_employee_unique ON public.company_memberships USING btree (company_id, employee_id) WHERE (employee_id IS NOT NULL)` |
| `company_memberships_company_id_employee_code_key` | false | true | true | `CREATE UNIQUE INDEX company_memberships_company_id_employee_code_key ON public.company_memberships USING btree (company_id, employee_code)` |
| `company_memberships_company_id_user_id_key` | false | true | true | `CREATE UNIQUE INDEX company_memberships_company_id_user_id_key ON public.company_memberships USING btree (company_id, user_id)` |
| `company_memberships_id_company_id_key` | false | true | true | `CREATE UNIQUE INDEX company_memberships_id_company_id_key ON public.company_memberships USING btree (id, company_id)` |
| `company_memberships_pkey` | true | true | true | `CREATE UNIQUE INDEX company_memberships_pkey ON public.company_memberships USING btree (id)` |
| `idx_memberships_company_employee` | false | false | true | `CREATE INDEX idx_memberships_company_employee ON public.company_memberships USING btree (company_id, employee_id)` |
| `idx_memberships_company_status` | false | false | true | `CREATE INDEX idx_memberships_company_status ON public.company_memberships USING btree (company_id, status)` |
| `idx_memberships_user` | false | false | true | `CREATE INDEX idx_memberships_user ON public.company_memberships USING btree (user_id)` |

### `public.company_module_settings`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `company_module_settings_company_id_module_key_key` | false | true | true | `CREATE UNIQUE INDEX company_module_settings_company_id_module_key_key ON public.company_module_settings USING btree (company_id, module_key)` |
| `company_module_settings_pkey` | true | true | true | `CREATE UNIQUE INDEX company_module_settings_pkey ON public.company_module_settings USING btree (id)` |
| `idx_module_settings_company` | false | false | true | `CREATE INDEX idx_module_settings_company ON public.company_module_settings USING btree (company_id)` |

### `public.company_notification_settings`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `company_notification_settings_company_id_key` | false | true | true | `CREATE UNIQUE INDEX company_notification_settings_company_id_key ON public.company_notification_settings USING btree (company_id)` |
| `company_notification_settings_pkey` | true | true | true | `CREATE UNIQUE INDEX company_notification_settings_pkey ON public.company_notification_settings USING btree (id)` |

### `public.company_password_history`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `company_password_history_pkey` | true | true | true | `CREATE UNIQUE INDEX company_password_history_pkey ON public.company_password_history USING btree (id)` |
| `company_password_history_user_idx` | false | false | true | `CREATE INDEX company_password_history_user_idx ON public.company_password_history USING btree (user_id, created_at DESC)` |

### `public.company_password_reset_challenges`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `company_password_reset_challenges_lookup_idx` | false | false | true | `CREATE INDEX company_password_reset_challenges_lookup_idx ON public.company_password_reset_challenges USING btree (company_id, user_id, used_at, revoked_at)` |
| `company_password_reset_challenges_pkey` | true | true | true | `CREATE UNIQUE INDEX company_password_reset_challenges_pkey ON public.company_password_reset_challenges USING btree (id)` |

### `public.company_preferences`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `company_preferences_company_id_key` | false | true | true | `CREATE UNIQUE INDEX company_preferences_company_id_key ON public.company_preferences USING btree (company_id)` |
| `company_preferences_pkey` | true | true | true | `CREATE UNIQUE INDEX company_preferences_pkey ON public.company_preferences USING btree (id)` |

### `public.company_security_policies`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `company_security_policies_company_id_key` | false | true | true | `CREATE UNIQUE INDEX company_security_policies_company_id_key ON public.company_security_policies USING btree (company_id)` |
| `company_security_policies_pkey` | true | true | true | `CREATE UNIQUE INDEX company_security_policies_pkey ON public.company_security_policies USING btree (id)` |

### `public.departments`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `departments_company_id_department_code_key` | false | true | true | `CREATE UNIQUE INDEX departments_company_id_department_code_key ON public.departments USING btree (company_id, department_code)` |
| `departments_company_id_id_key` | false | true | true | `CREATE UNIQUE INDEX departments_company_id_id_key ON public.departments USING btree (company_id, id)` |
| `departments_pkey` | true | true | true | `CREATE UNIQUE INDEX departments_pkey ON public.departments USING btree (id)` |
| `idx_departments_company` | false | false | true | `CREATE INDEX idx_departments_company ON public.departments USING btree (company_id)` |

### `public.erp_account_balances`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_account_balances_company_id_account_id_fiscal_period_id_key` | false | true | true | `CREATE UNIQUE INDEX erp_account_balances_company_id_account_id_fiscal_period_id_key ON public.erp_account_balances USING btree (company_id, account_id, fiscal_period_id)` |
| `erp_account_balances_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_account_balances_pkey ON public.erp_account_balances USING btree (id)` |

### `public.erp_bank_accounts`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_bank_accounts_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_bank_accounts_pkey ON public.erp_bank_accounts USING btree (id)` |

### `public.erp_chart_of_accounts`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_chart_of_accounts_company_id_account_code_key` | false | true | true | `CREATE UNIQUE INDEX erp_chart_of_accounts_company_id_account_code_key ON public.erp_chart_of_accounts USING btree (company_id, account_code)` |
| `erp_chart_of_accounts_company_id_id_key` | false | true | true | `CREATE UNIQUE INDEX erp_chart_of_accounts_company_id_id_key ON public.erp_chart_of_accounts USING btree (company_id, id)` |
| `erp_chart_of_accounts_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_chart_of_accounts_pkey ON public.erp_chart_of_accounts USING btree (id)` |

### `public.erp_document_lines`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_document_lines_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_document_lines_pkey ON public.erp_document_lines USING btree (id)` |

### `public.erp_document_sequences`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_document_sequences_company_id_module_key_financial_year_key` | false | true | true | `CREATE UNIQUE INDEX erp_document_sequences_company_id_module_key_financial_year_key ON public.erp_document_sequences USING btree (company_id, module_key, financial_year)` |
| `erp_document_sequences_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_document_sequences_pkey ON public.erp_document_sequences USING btree (id)` |

### `public.erp_documents`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_documents_company_id_id_key` | false | true | true | `CREATE UNIQUE INDEX erp_documents_company_id_id_key ON public.erp_documents USING btree (company_id, id)` |
| `erp_documents_company_module_idx` | false | false | true | `CREATE INDEX erp_documents_company_module_idx ON public.erp_documents USING btree (company_id, module_key)` |
| `erp_documents_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_documents_pkey ON public.erp_documents USING btree (id)` |
| `idx_documents_company_module` | false | false | true | `CREATE INDEX idx_documents_company_module ON public.erp_documents USING btree (company_id, module_key)` |

### `public.erp_fiscal_periods`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_fiscal_periods_company_id_period_name_key` | false | true | true | `CREATE UNIQUE INDEX erp_fiscal_periods_company_id_period_name_key ON public.erp_fiscal_periods USING btree (company_id, period_name)` |
| `erp_fiscal_periods_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_fiscal_periods_pkey ON public.erp_fiscal_periods USING btree (id)` |

### `public.erp_goods_receipt_lines`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_goods_receipt_lines_company_receipt_idx` | false | false | true | `CREATE INDEX erp_goods_receipt_lines_company_receipt_idx ON public.erp_goods_receipt_lines USING btree (company_id, receipt_id)` |
| `erp_goods_receipt_lines_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_goods_receipt_lines_pkey ON public.erp_goods_receipt_lines USING btree (id)` |

### `public.erp_goods_receipts`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_goods_receipts_company_id_receipt_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_goods_receipts_company_id_receipt_number_key ON public.erp_goods_receipts USING btree (company_id, receipt_number)` |
| `erp_goods_receipts_company_po_idx` | false | false | true | `CREATE INDEX erp_goods_receipts_company_po_idx ON public.erp_goods_receipts USING btree (company_id, purchase_order_id)` |
| `erp_goods_receipts_company_status_date_idx` | false | false | true | `CREATE INDEX erp_goods_receipts_company_status_date_idx ON public.erp_goods_receipts USING btree (company_id, status, receipt_date DESC)` |
| `erp_goods_receipts_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_goods_receipts_pkey ON public.erp_goods_receipts USING btree (id)` |
| `idx_goods_receipts_date` | false | false | true | `CREATE INDEX idx_goods_receipts_date ON public.erp_goods_receipts USING btree (company_id, receipt_date DESC)` |

### `public.erp_item_batches`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_item_batches_company_id_item_id_store_id_batch_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_item_batches_company_id_item_id_store_id_batch_number_key ON public.erp_item_batches USING btree (company_id, item_id, store_id, batch_number)` |
| `erp_item_batches_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_item_batches_pkey ON public.erp_item_batches USING btree (id)` |
| `idx_item_batches_expiry` | false | false | true | `CREATE INDEX idx_item_batches_expiry ON public.erp_item_batches USING btree (company_id, expiry_date)` |

### `public.erp_item_consumption_lines`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_item_consumption_lines_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_item_consumption_lines_pkey ON public.erp_item_consumption_lines USING btree (id)` |

### `public.erp_item_consumptions`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_item_consumptions_company_id_consumption_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_item_consumptions_company_id_consumption_number_key ON public.erp_item_consumptions USING btree (company_id, consumption_number)` |
| `erp_item_consumptions_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_item_consumptions_pkey ON public.erp_item_consumptions USING btree (id)` |

### `public.erp_item_serial_numbers`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_item_serial_numbers_company_id_serial_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_item_serial_numbers_company_id_serial_number_key ON public.erp_item_serial_numbers USING btree (company_id, serial_number)` |
| `erp_item_serial_numbers_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_item_serial_numbers_pkey ON public.erp_item_serial_numbers USING btree (id)` |
| `idx_serial_numbers_item` | false | false | true | `CREATE INDEX idx_serial_numbers_item ON public.erp_item_serial_numbers USING btree (company_id, item_id)` |

### `public.erp_items`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_items_company_id_id_key` | false | true | true | `CREATE UNIQUE INDEX erp_items_company_id_id_key ON public.erp_items USING btree (company_id, id)` |
| `erp_items_company_id_kind_code_key` | false | true | true | `CREATE UNIQUE INDEX erp_items_company_id_kind_code_key ON public.erp_items USING btree (company_id, kind, code)` |
| `erp_items_company_kind_idx` | false | false | true | `CREATE INDEX erp_items_company_kind_idx ON public.erp_items USING btree (company_id, kind)` |
| `erp_items_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_items_pkey ON public.erp_items USING btree (id)` |
| `idx_items_company_kind` | false | false | true | `CREATE INDEX idx_items_company_kind ON public.erp_items USING btree (company_id, kind)` |

### `public.erp_journal_entries`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_journal_entries_company_date_idx` | false | false | true | `CREATE INDEX erp_journal_entries_company_date_idx ON public.erp_journal_entries USING btree (company_id, journal_date)` |
| `erp_journal_entries_company_id_journal_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_journal_entries_company_id_journal_number_key ON public.erp_journal_entries USING btree (company_id, journal_number)` |
| `erp_journal_entries_company_id_key` | false | true | true | `CREATE UNIQUE INDEX erp_journal_entries_company_id_key ON public.erp_journal_entries USING btree (company_id, id)` |
| `erp_journal_entries_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_journal_entries_pkey ON public.erp_journal_entries USING btree (id)` |
| `idx_journal_entries_date` | false | false | true | `CREATE INDEX idx_journal_entries_date ON public.erp_journal_entries USING btree (company_id, journal_date DESC)` |

### `public.erp_journal_entry_lines`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_journal_entry_lines_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_journal_entry_lines_pkey ON public.erp_journal_entry_lines USING btree (id)` |

### `public.erp_parties`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_parties_company_id_id_key` | false | true | true | `CREATE UNIQUE INDEX erp_parties_company_id_id_key ON public.erp_parties USING btree (company_id, id)` |
| `erp_parties_company_id_party_type_code_key` | false | true | true | `CREATE UNIQUE INDEX erp_parties_company_id_party_type_code_key ON public.erp_parties USING btree (company_id, party_type, code)` |
| `erp_parties_company_type_idx` | false | false | true | `CREATE INDEX erp_parties_company_type_idx ON public.erp_parties USING btree (company_id, party_type)` |
| `erp_parties_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_parties_pkey ON public.erp_parties USING btree (id)` |

### `public.erp_payment_allocations`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_payment_allocations_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_payment_allocations_pkey ON public.erp_payment_allocations USING btree (id)` |

### `public.erp_payments`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_payments_company_id_payment_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_payments_company_id_payment_number_key ON public.erp_payments USING btree (company_id, payment_number)` |
| `erp_payments_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_payments_pkey ON public.erp_payments USING btree (id)` |
| `idx_payments_date` | false | false | true | `CREATE INDEX idx_payments_date ON public.erp_payments USING btree (company_id, payment_date DESC)` |

### `public.erp_purchase_order_lines`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_purchase_order_lines_company_po_idx` | false | false | true | `CREATE INDEX erp_purchase_order_lines_company_po_idx ON public.erp_purchase_order_lines USING btree (company_id, purchase_order_id)` |
| `erp_purchase_order_lines_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_purchase_order_lines_pkey ON public.erp_purchase_order_lines USING btree (id)` |

### `public.erp_purchase_orders`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_purchase_orders_company_id_order_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_purchase_orders_company_id_order_number_key ON public.erp_purchase_orders USING btree (company_id, order_number)` |
| `erp_purchase_orders_company_status_date_idx` | false | false | true | `CREATE INDEX erp_purchase_orders_company_status_date_idx ON public.erp_purchase_orders USING btree (company_id, status, order_date DESC)` |
| `erp_purchase_orders_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_purchase_orders_pkey ON public.erp_purchase_orders USING btree (id)` |
| `idx_purchase_orders_date` | false | false | true | `CREATE INDEX idx_purchase_orders_date ON public.erp_purchase_orders USING btree (company_id, order_date DESC)` |

### `public.erp_sales`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_sales_company_date_idx` | false | false | true | `CREATE INDEX erp_sales_company_date_idx ON public.erp_sales USING btree (company_id, sale_date)` |
| `erp_sales_company_id_id_key` | false | true | true | `CREATE UNIQUE INDEX erp_sales_company_id_id_key ON public.erp_sales USING btree (company_id, id)` |
| `erp_sales_company_id_voucher_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_sales_company_id_voucher_number_key ON public.erp_sales USING btree (company_id, voucher_number)` |
| `erp_sales_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_sales_pkey ON public.erp_sales USING btree (id)` |
| `idx_sales_company_date` | false | false | true | `CREATE INDEX idx_sales_company_date ON public.erp_sales USING btree (company_id, sale_date)` |

### `public.erp_sales_lines`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_sales_lines_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_sales_lines_pkey ON public.erp_sales_lines USING btree (id)` |

### `public.erp_stock_adjustment_lines`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stock_adjustment_lines_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stock_adjustment_lines_pkey ON public.erp_stock_adjustment_lines USING btree (id)` |

### `public.erp_stock_adjustments`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stock_adjustments_company_id_adjustment_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_stock_adjustments_company_id_adjustment_number_key ON public.erp_stock_adjustments USING btree (company_id, adjustment_number)` |
| `erp_stock_adjustments_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stock_adjustments_pkey ON public.erp_stock_adjustments USING btree (id)` |

### `public.erp_stock_balances`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stock_balances_company_id_store_id_item_id_key` | false | true | true | `CREATE UNIQUE INDEX erp_stock_balances_company_id_store_id_item_id_key ON public.erp_stock_balances USING btree (company_id, store_id, item_id)` |
| `erp_stock_balances_company_item_idx` | false | false | true | `CREATE INDEX erp_stock_balances_company_item_idx ON public.erp_stock_balances USING btree (company_id, item_id)` |
| `erp_stock_balances_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stock_balances_pkey ON public.erp_stock_balances USING btree (id)` |
| `idx_stock_balances_item` | false | false | true | `CREATE INDEX idx_stock_balances_item ON public.erp_stock_balances USING btree (company_id, item_id)` |

### `public.erp_stock_count_lines`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stock_count_lines_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stock_count_lines_pkey ON public.erp_stock_count_lines USING btree (id)` |

### `public.erp_stock_counts`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stock_counts_company_id_count_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_stock_counts_company_id_count_number_key ON public.erp_stock_counts USING btree (company_id, count_number)` |
| `erp_stock_counts_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stock_counts_pkey ON public.erp_stock_counts USING btree (id)` |

### `public.erp_stock_issue_lines`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stock_issue_lines_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stock_issue_lines_pkey ON public.erp_stock_issue_lines USING btree (id)` |

### `public.erp_stock_issues`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stock_issues_company_id_issue_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_stock_issues_company_id_issue_number_key ON public.erp_stock_issues USING btree (company_id, issue_number)` |
| `erp_stock_issues_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stock_issues_pkey ON public.erp_stock_issues USING btree (id)` |

### `public.erp_stock_movements`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stock_movements_company_date_idx` | false | false | true | `CREATE INDEX erp_stock_movements_company_date_idx ON public.erp_stock_movements USING btree (company_id, movement_date)` |
| `erp_stock_movements_company_document_idx` | false | false | true | `CREATE INDEX erp_stock_movements_company_document_idx ON public.erp_stock_movements USING btree (company_id, document_type, document_id)` |
| `erp_stock_movements_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stock_movements_pkey ON public.erp_stock_movements USING btree (id)` |
| `idx_stock_movements_date` | false | false | true | `CREATE INDEX idx_stock_movements_date ON public.erp_stock_movements USING btree (company_id, movement_date DESC)` |

### `public.erp_stock_return_lines`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stock_return_lines_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stock_return_lines_pkey ON public.erp_stock_return_lines USING btree (id)` |

### `public.erp_stock_returns`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stock_returns_company_id_return_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_stock_returns_company_id_return_number_key ON public.erp_stock_returns USING btree (company_id, return_number)` |
| `erp_stock_returns_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stock_returns_pkey ON public.erp_stock_returns USING btree (id)` |

### `public.erp_stock_transfer_lines`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stock_transfer_lines_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stock_transfer_lines_pkey ON public.erp_stock_transfer_lines USING btree (id)` |

### `public.erp_stock_transfers`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stock_transfers_company_id_transfer_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_stock_transfers_company_id_transfer_number_key ON public.erp_stock_transfers USING btree (company_id, transfer_number)` |
| `erp_stock_transfers_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stock_transfers_pkey ON public.erp_stock_transfers USING btree (id)` |

### `public.erp_store_request_lines`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_store_request_lines_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_store_request_lines_pkey ON public.erp_store_request_lines USING btree (id)` |

### `public.erp_store_requests`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_store_requests_company_id_request_number_key` | false | true | true | `CREATE UNIQUE INDEX erp_store_requests_company_id_request_number_key ON public.erp_store_requests USING btree (company_id, request_number)` |
| `erp_store_requests_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_store_requests_pkey ON public.erp_store_requests USING btree (id)` |

### `public.erp_stores`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_stores_company_id_code_key` | false | true | true | `CREATE UNIQUE INDEX erp_stores_company_id_code_key ON public.erp_stores USING btree (company_id, code)` |
| `erp_stores_company_id_id_key` | false | true | true | `CREATE UNIQUE INDEX erp_stores_company_id_id_key ON public.erp_stores USING btree (company_id, id)` |
| `erp_stores_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_stores_pkey ON public.erp_stores USING btree (id)` |
| `idx_stores_company` | false | false | true | `CREATE INDEX idx_stores_company ON public.erp_stores USING btree (company_id)` |

### `public.erp_tax_rates`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `erp_tax_rates_company_id_tax_code_key` | false | true | true | `CREATE UNIQUE INDEX erp_tax_rates_company_id_tax_code_key ON public.erp_tax_rates USING btree (company_id, tax_code)` |
| `erp_tax_rates_pkey` | true | true | true | `CREATE UNIQUE INDEX erp_tax_rates_pkey ON public.erp_tax_rates USING btree (id)` |

### `public.membership_roles`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `membership_roles_pkey` | true | true | true | `CREATE UNIQUE INDEX membership_roles_pkey ON public.membership_roles USING btree (company_id, membership_id, role_id)` |

### `public.permissions`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `permissions_permission_key_key` | false | true | true | `CREATE UNIQUE INDEX permissions_permission_key_key ON public.permissions USING btree (permission_key)` |
| `permissions_pkey` | true | true | true | `CREATE UNIQUE INDEX permissions_pkey ON public.permissions USING btree (id)` |

### `public.role_permissions`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `role_permissions_pkey` | true | true | true | `CREATE UNIQUE INDEX role_permissions_pkey ON public.role_permissions USING btree (company_id, role_id, permission_id)` |

### `public.roles`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `idx_roles_company` | false | false | true | `CREATE INDEX idx_roles_company ON public.roles USING btree (company_id)` |
| `roles_company_id_id_key` | false | true | true | `CREATE UNIQUE INDEX roles_company_id_id_key ON public.roles USING btree (company_id, id)` |
| `roles_company_id_role_code_key` | false | true | true | `CREATE UNIQUE INDEX roles_company_id_role_code_key ON public.roles USING btree (company_id, role_code)` |
| `roles_pkey` | true | true | true | `CREATE UNIQUE INDEX roles_pkey ON public.roles USING btree (id)` |

### `public.user_sessions`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `idx_sessions_company_membership` | false | false | true | `CREATE INDEX idx_sessions_company_membership ON public.user_sessions USING btree (company_id, membership_id)` |
| `idx_sessions_expiry` | false | false | true | `CREATE INDEX idx_sessions_expiry ON public.user_sessions USING btree (expires_at)` |
| `idx_sessions_membership` | false | false | true | `CREATE INDEX idx_sessions_membership ON public.user_sessions USING btree (company_id, membership_id)` |
| `user_sessions_pkey` | true | true | true | `CREATE UNIQUE INDEX user_sessions_pkey ON public.user_sessions USING btree (id)` |
| `user_sessions_token_hash_key` | false | true | true | `CREATE UNIQUE INDEX user_sessions_token_hash_key ON public.user_sessions USING btree (token_hash)` |

### `public.users`

| Name | Primary | Unique | Valid | Definition |
|---|---|---|---|---|
| `users_email_key` | false | true | true | `CREATE UNIQUE INDEX users_email_key ON public.users USING btree (email)` |
| `users_pkey` | true | true | true | `CREATE UNIQUE INDEX users_pkey ON public.users USING btree (id)` |
| `users_username_key` | false | true | true | `CREATE UNIQUE INDEX users_username_key ON public.users USING btree (username)` |

## Row-level security

| Schema | Table | Owner | RLS enabled | FORCE RLS |
|---|---|---|---:|---:|
| `nexora_super_admin` | `erp_parties` | `neondb_owner` | false | false |
| `nexora_super_admin` | `platform_settings` | `neondb_owner` | false | false |
| `nexora_super_admin` | `super_admin_audit_logs` | `neondb_owner` | false | false |
| `nexora_super_admin` | `super_admin_password_reset_challenges` | `neondb_owner` | false | false |
| `nexora_super_admin` | `super_admin_permissions` | `neondb_owner` | false | false |
| `nexora_super_admin` | `super_admin_role_assignments` | `neondb_owner` | false | false |
| `nexora_super_admin` | `super_admin_role_permissions` | `neondb_owner` | false | false |
| `nexora_super_admin` | `super_admin_roles` | `neondb_owner` | false | false |
| `nexora_super_admin` | `super_admin_sessions` | `neondb_owner` | false | false |
| `nexora_super_admin` | `super_admins` | `neondb_owner` | false | false |
| `public` | `branches` | `neondb_owner` | true | false |
| `public` | `business_partners` | `neondb_owner` | false | false |
| `public` | `companies` | `neondb_owner` | true | false |
| `public` | `company_audit_logs` | `neondb_owner` | true | false |
| `public` | `company_backup_jobs` | `neondb_owner` | true | false |
| `public` | `company_general_settings` | `neondb_owner` | true | false |
| `public` | `company_memberships` | `neondb_owner` | true | false |
| `public` | `company_module_settings` | `neondb_owner` | true | false |
| `public` | `company_notification_settings` | `neondb_owner` | true | false |
| `public` | `company_password_history` | `neondb_owner` | false | false |
| `public` | `company_password_reset_challenges` | `neondb_owner` | false | false |
| `public` | `company_preferences` | `neondb_owner` | true | false |
| `public` | `company_security_policies` | `neondb_owner` | true | false |
| `public` | `departments` | `neondb_owner` | true | false |
| `public` | `erp_account_balances` | `neondb_owner` | true | false |
| `public` | `erp_bank_accounts` | `neondb_owner` | true | false |
| `public` | `erp_chart_of_accounts` | `neondb_owner` | true | false |
| `public` | `erp_document_lines` | `neondb_owner` | true | false |
| `public` | `erp_document_sequences` | `neondb_owner` | true | false |
| `public` | `erp_documents` | `neondb_owner` | true | false |
| `public` | `erp_fiscal_periods` | `neondb_owner` | true | false |
| `public` | `erp_goods_receipt_lines` | `neondb_owner` | true | false |
| `public` | `erp_goods_receipts` | `neondb_owner` | true | false |
| `public` | `erp_item_batches` | `neondb_owner` | true | false |
| `public` | `erp_item_consumption_lines` | `neondb_owner` | true | false |
| `public` | `erp_item_consumptions` | `neondb_owner` | true | false |
| `public` | `erp_item_serial_numbers` | `neondb_owner` | true | false |
| `public` | `erp_items` | `neondb_owner` | true | false |
| `public` | `erp_journal_entries` | `neondb_owner` | true | false |
| `public` | `erp_journal_entry_lines` | `neondb_owner` | true | false |
| `public` | `erp_parties` | `neondb_owner` | true | false |
| `public` | `erp_payment_allocations` | `neondb_owner` | true | false |
| `public` | `erp_payments` | `neondb_owner` | true | false |
| `public` | `erp_purchase_order_lines` | `neondb_owner` | true | false |
| `public` | `erp_purchase_orders` | `neondb_owner` | true | false |
| `public` | `erp_sales` | `neondb_owner` | true | false |
| `public` | `erp_sales_lines` | `neondb_owner` | true | false |
| `public` | `erp_stock_adjustment_lines` | `neondb_owner` | true | false |
| `public` | `erp_stock_adjustments` | `neondb_owner` | true | false |
| `public` | `erp_stock_balances` | `neondb_owner` | true | false |
| `public` | `erp_stock_count_lines` | `neondb_owner` | true | false |
| `public` | `erp_stock_counts` | `neondb_owner` | true | false |
| `public` | `erp_stock_issue_lines` | `neondb_owner` | true | false |
| `public` | `erp_stock_issues` | `neondb_owner` | true | false |
| `public` | `erp_stock_movements` | `neondb_owner` | true | false |
| `public` | `erp_stock_return_lines` | `neondb_owner` | true | false |
| `public` | `erp_stock_returns` | `neondb_owner` | true | false |
| `public` | `erp_stock_transfer_lines` | `neondb_owner` | true | false |
| `public` | `erp_stock_transfers` | `neondb_owner` | true | false |
| `public` | `erp_store_request_lines` | `neondb_owner` | true | false |
| `public` | `erp_store_requests` | `neondb_owner` | true | false |
| `public` | `erp_stores` | `neondb_owner` | true | false |
| `public` | `erp_tax_rates` | `neondb_owner` | true | false |
| `public` | `membership_roles` | `neondb_owner` | true | false |
| `public` | `permissions` | `neondb_owner` | true | false |
| `public` | `role_permissions` | `neondb_owner` | true | false |
| `public` | `roles` | `neondb_owner` | true | false |
| `public` | `user_sessions` | `neondb_owner` | true | false |
| `public` | `users` | `neondb_owner` | true | false |

## RLS policies

### `public.branches`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `branches_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.companies`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `companies_self_tenant` | PERMISSIVE | `{public}` | ALL | `((id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.company_audit_logs`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `company_audit_logs_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.company_backup_jobs`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `company_backup_jobs_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.company_general_settings`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `company_general_settings_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.company_memberships`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `company_memberships_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.company_module_settings`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `company_module_settings_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.company_notification_settings`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `company_notification_settings_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.company_preferences`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `company_preferences_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.company_security_policies`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `company_security_policies_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.departments`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `departments_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_account_balances`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_bank_accounts`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_chart_of_accounts`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_document_lines`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_documents p<br>  WHERE ((p.id = erp_document_lines.document_id) AND (p.company_id = erp_document_lines.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_documents p<br>  WHERE ((p.id = erp_document_lines.document_id) AND (p.company_id = erp_document_lines.company_id)))))` |

### `public.erp_document_sequences`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_documents`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_fiscal_periods`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_goods_receipt_lines`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_goods_receipts p<br>  WHERE ((p.id = erp_goods_receipt_lines.receipt_id) AND (p.company_id = erp_goods_receipt_lines.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_goods_receipts p<br>  WHERE ((p.id = erp_goods_receipt_lines.receipt_id) AND (p.company_id = erp_goods_receipt_lines.company_id)))))` |

### `public.erp_goods_receipts`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_item_batches`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_item_consumption_lines`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_item_consumptions p<br>  WHERE ((p.id = erp_item_consumption_lines.consumption_id) AND (p.company_id = erp_item_consumption_lines.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_item_consumptions p<br>  WHERE ((p.id = erp_item_consumption_lines.consumption_id) AND (p.company_id = erp_item_consumption_lines.company_id)))))` |

### `public.erp_item_consumptions`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_item_serial_numbers`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_items`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_journal_entries`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_journal_entry_lines`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_journal_entries p<br>  WHERE ((p.id = erp_journal_entry_lines.journal_entry_id) AND (p.company_id = erp_journal_entry_lines.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_journal_entries p<br>  WHERE ((p.id = erp_journal_entry_lines.journal_entry_id) AND (p.company_id = erp_journal_entry_lines.company_id)))))` |

### `public.erp_parties`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_payment_allocations`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_payments p<br>  WHERE ((p.id = erp_payment_allocations.payment_id) AND (p.company_id = erp_payment_allocations.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_payments p<br>  WHERE ((p.id = erp_payment_allocations.payment_id) AND (p.company_id = erp_payment_allocations.company_id)))))` |

### `public.erp_payments`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_purchase_order_lines`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_purchase_orders p<br>  WHERE ((p.id = erp_purchase_order_lines.purchase_order_id) AND (p.company_id = erp_purchase_order_lines.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_purchase_orders p<br>  WHERE ((p.id = erp_purchase_order_lines.purchase_order_id) AND (p.company_id = erp_purchase_order_lines.company_id)))))` |

### `public.erp_purchase_orders`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_sales`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_sales_lines`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_sales p<br>  WHERE ((p.id = erp_sales_lines.sale_id) AND (p.company_id = erp_sales_lines.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_sales p<br>  WHERE ((p.id = erp_sales_lines.sale_id) AND (p.company_id = erp_sales_lines.company_id)))))` |

### `public.erp_stock_adjustment_lines`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_stock_adjustments p<br>  WHERE ((p.id = erp_stock_adjustment_lines.adjustment_id) AND (p.company_id = erp_stock_adjustment_lines.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_stock_adjustments p<br>  WHERE ((p.id = erp_stock_adjustment_lines.adjustment_id) AND (p.company_id = erp_stock_adjustment_lines.company_id)))))` |

### `public.erp_stock_adjustments`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_stock_balances`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_stock_count_lines`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_stock_counts p<br>  WHERE ((p.id = erp_stock_count_lines.count_id) AND (p.company_id = erp_stock_count_lines.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_stock_counts p<br>  WHERE ((p.id = erp_stock_count_lines.count_id) AND (p.company_id = erp_stock_count_lines.company_id)))))` |

### `public.erp_stock_counts`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_stock_issue_lines`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_stock_issues p<br>  WHERE ((p.id = erp_stock_issue_lines.issue_id) AND (p.company_id = erp_stock_issue_lines.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_stock_issues p<br>  WHERE ((p.id = erp_stock_issue_lines.issue_id) AND (p.company_id = erp_stock_issue_lines.company_id)))))` |

### `public.erp_stock_issues`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_stock_movements`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_stock_return_lines`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_stock_returns p<br>  WHERE ((p.id = erp_stock_return_lines.return_id) AND (p.company_id = erp_stock_return_lines.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_stock_returns p<br>  WHERE ((p.id = erp_stock_return_lines.return_id) AND (p.company_id = erp_stock_return_lines.company_id)))))` |

### `public.erp_stock_returns`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_stock_transfer_lines`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_stock_transfers p<br>  WHERE ((p.id = erp_stock_transfer_lines.transfer_id) AND (p.company_id = erp_stock_transfer_lines.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_stock_transfers p<br>  WHERE ((p.id = erp_stock_transfer_lines.transfer_id) AND (p.company_id = erp_stock_transfer_lines.company_id)))))` |

### `public.erp_stock_transfers`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_store_request_lines`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_store_requests p<br>  WHERE ((p.id = erp_store_request_lines.request_id) AND (p.company_id = erp_store_request_lines.company_id)))))` | `(((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)) AND (EXISTS ( SELECT 1<br>   FROM erp_store_requests p<br>  WHERE ((p.id = erp_store_request_lines.request_id) AND (p.company_id = erp_store_request_lines.company_id)))))` |

### `public.erp_store_requests`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_stores`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.erp_tax_rates`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `tenant_erp_direct` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.membership_roles`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `membership_roles_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.permissions`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `permissions_catalog_read` | PERMISSIVE | `{public}` | ALL | `true` | `false` |

### `public.role_permissions`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `role_permissions_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.roles`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `roles_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.user_sessions`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `user_sessions_tenant` | PERMISSIVE | `{public}` | ALL | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` | `((company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text))` |

### `public.users`

| Policy | Mode | Roles | Command | USING | WITH CHECK |
|---|---|---|---|---|---|
| `users_tenant` | PERMISSIVE | `{public}` | ALL | `(EXISTS ( SELECT 1<br>   FROM company_memberships cm<br>  WHERE ((cm.user_id = users.id) AND ((cm.company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)))))` | `(EXISTS ( SELECT 1<br>   FROM company_memberships cm<br>  WHERE ((cm.user_id = users.id) AND ((cm.company_id)::text = NULLIF(current_setting('app.current_company_id'::text, true), ''::text)))))` |

## Migration history

- Local numbered migration files found: **13** (006_company_verification_codes.sql, 007_company_tenant_rls.sql, 008_company_password_recovery.sql, 009_general_settings_default_branch.sql, 010_core_erp_operational.sql, 011_company_backup_payload.sql, 012_active_companies_default.sql, 013_platform_rbac_tiers.sql, 014_platform_settings.sql, 015_employee_membership_relationship.sql, 016_company_admin_full_company_permissions.sql, 017_financial_ledger.sql, 018_company_code_sequence.sql).
- Database migration ledger found: **false**.
- No authoritative numbered-migration ledger was found at `public.nexora_migration_history`; repository files alone do not establish which migrations ran.

## Interpretation and limits

- The connected role is non-superuser but has `BYPASSRLS`; metadata is visible, but this role cannot be used to demonstrate tenant RLS enforcement.
- This audit is schema/catalog-only. It did not read application/customer records, test endpoint behavior, or validate tenant isolation.
- Do not change roles, grants, policies, schema, or data based on this report without a separate reviewed approval.



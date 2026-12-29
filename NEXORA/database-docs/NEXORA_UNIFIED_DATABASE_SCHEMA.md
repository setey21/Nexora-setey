# NEXORA — Full Unified Database Schema (Zero Duplication, Single-Table-Per-Concept)

> **Design Principle:** One canonical concept = **one table**. No duplicate tables (`erp_sales` vs `erp_documents`, `customers` vs `suppliers` vs `employees`, `items` vs `products` vs `services`, 14 separate lookup tables, 5 separate settings tables, or separate Super Admin vs Company session/audit tables).
> Every table enforces **composite tenant isolation (`company_id, id`)**, strict **foreign keys**, and **PostgreSQL 3NF normalization** (JSONB only for rare module-specific extra fields).

**Total Unified Tables: 26** (20 core domain tables + 6 system/ops tables — covers 100% of NEXORA frontend features + backend auth/security).

---

## 1. Duplication Removed (Mapping from Frontend & Existing Migrations)

| Duplicate Concept Before | Unified Single Table | Discriminator / Pattern |
|---|---|---|
| `items`, `products`, `services` (`erp_items`) | **`trade_elements`** | `element_type` IN (`ITEM`, `PRODUCT`, `SERVICE`) |
| `employees`, `customers`, `suppliers` (`erp_parties`) | **`parties`** | `party_type` IN (`EMPLOYEE`, `CUSTOMER`, `SUPPLIER`) |
| `branches` + `stores` (`erp_stores`) + warehouses | **`locations`** | `location_type` IN (`BRANCH`, `STORE`, `WAREHOUSE`) + self-FK `parent_id` |
| `erp_sales` + `erp_documents` + 12 voucher modules (`cash-sales`, `credit-sales`, `sales-return`, `purchase-order`, `goods-receiving`, `store-request`, `store-issue`, `store-transfer`, `store-return`, `stock-adjustment`, `item-consumption`, `opening-balance`) | **`vouchers`** + **`voucher_lines`** | `voucher_type` (all 12 operations share ONE header & line schema) |
| `nexora_voucher_sequences` + `nexora_business_sequences` | **`code_sequences`** | `(company_id, scope_key)` atomic counter |
| 14 `miscLibraries` + 6 library `categories` (`UOM`, `Currency`, `PaymentMethod`, `Gender`, `Religion`, `TIN/ID types`, `BusinessType`, `CountryLanguage`, `OrgUnitType`, `Activity`, `Cart`, `VoucherType`, categories) | **`reference_items`** | `ref_type` (single self-referencing lookup table) |
| `company_general_settings`, `company_preferences`, `company_notification_settings`, `company_security_policies`, `company_module_settings` | **`company_settings`** | `setting_group` (`GENERAL`, `PREFERENCES`, `MODULES`, `NOTIFICATIONS`, `SECURITY`, `CALENDAR`) |
| `super_admin_users` + `users` + `company_memberships` | **`users`** | `account_type` IN (`SUPER_ADMIN`, `COMPANY_USER`) — nullable `company_id` enforced by `CHECK` |
| `super_admin_roles` + `roles` | **`roles`** | `scope` IN (`PLATFORM`, `COMPANY`) |
| `super_admin_permissions` + `permissions` | **`permissions`** | `category_id` (`platform` vs company modules) |
| `role_permissions` + `department_recommended_permissions` + `user_permission_overrides` | **`permission_rules`** | Typed nullable FKs (`role_id`, `department_id`, `user_id`) + `CHECK (num_nonnulls(...) = 1)` + `effect` (`ALLOW`/`DENY`) |
| `user_role_assignments` + `department_default_roles` | **`role_assignments`** | Typed nullable FKs (`user_id`, `department_id`) + `CHECK (num_nonnulls(...) = 1)` |
| `user_sessions` + `super_admin_sessions` | **`sessions`** | `account_type` + nullable `company_id` |
| `company_password_reset_challenges` + Super Admin reset + email verification | **`auth_challenges`** | `challenge_type` IN (`PASSWORD_RESET_OTP`, `EMAIL_VERIFY`, `INITIAL_SETUP`) |
| `company_audit_logs` + `super_admin_audit_logs` + frontend `activities` | **`audit_logs`** | `scope` + nullable `company_id` |
| `tasks` + `messages` + `notifications` | **`workspace_items`** | `item_type` IN (`TASK`, `MESSAGE`, `NOTIFICATION`) |
| IndexedDB `nexora-large-data` (`blobs`) + logo/photo base64 strings | **`files`** | Referenced by `file_id` FK |

---

## 2. Unified Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    companies ||--o{ locations : owns
    companies ||--o{ departments : owns
    companies ||--o{ parties : owns
    companies ||--o{ users : scopes
    companies ||--o{ roles : owns
    companies ||--o{ reference_items : defines
    companies ||--o{ trade_elements : owns
    companies ||--o{ vouchers : owns
    companies ||--o{ stock_balances : tracks
    companies ||--o{ stock_movements : logs
    companies ||--o{ company_settings : configures
    companies ||--o{ code_sequences : numbers
    companies ||--o{ workspace_items : contains
    companies ||--o{ backup_jobs : backs_up
    companies ||--o{ files : stores

    locations ||--o{ locations : parent_child
    departments ||--o{ parties : groups
    parties ||--o| users : links_login
    parties ||--o{ departments : manages

    roles ||--o{ role_assignments : assigned_via
    users ||--o{ role_assignments : receives
    departments ||--o{ role_assignments : defaults_to

    permissions ||--o{ permission_rules : governs
    roles ||--o{ permission_rules : grants
    departments ||--o{ permission_rules : limits
    users ||--o{ permission_rules : overrides

    users ||--o{ sessions : opens
    users ||--o{ auth_challenges : verifies
    users ||--o{ password_history : remembers
    users ||--o{ audit_logs : triggers
    users ||--o{ email_delivery_logs : receives

    reference_items ||--o{ reference_items : base_uom
    reference_items ||--o{ trade_elements : categorizes
    trade_elements ||--o{ voucher_lines : transacted_in
    vouchers ||--o{ voucher_lines : has_lines
    vouchers ||--o{ vouchers : references_parent
    vouchers ||--o{ payments : settled_by
    parties ||--o{ vouchers : counterparty
    locations ||--o{ vouchers : source_dest
    locations ||--o{ stock_balances : holds
    trade_elements ||--o{ stock_balances : balanced_by
    voucher_lines ||--o{ stock_movements : produces
    files ||--o{ trade_elements : image
    files ||--o{ companies : logo
    files ||--o{ parties : photo
```

---

## 3. Complete Table-by-Table Reference (All 20 Tables)

### Domain A — Multi-Tenancy, Structure & Files

#### 1. `companies` (Tenant Registry & Subscriptions)
Covers: Company profile, CVC verification (compatible with migration `006`), subscription plan/status/expiry, Super Admin company management.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | Tenant identifier |
| `company_code` | `VARCHAR(32)` | UNIQUE, NOT NULL | e.g. `NXR-0001` |
| `registration_number` | `INTEGER` | UNIQUE, NOT NULL | e.g. `1` → `C001` |
| `verification_code` | `VARCHAR(64)` | UNIQUE, NOT NULL | Format `NXR-XXXX-XXXX-C###` |
| `verification_code_hash` | `TEXT` | UNIQUE (partial) | Hashed CVC (migration `006`) |
| `verification_code_ciphertext` | `TEXT` | NULL | Encrypted CVC for Super Admin view |
| `verification_code_iv` | `TEXT` | NULL | AES-GCM IV |
| `verification_code_auth_tag` | `TEXT` | NULL | AES-GCM auth tag |
| `verification_code_status` | `VARCHAR(20)` | CHECK | `ACTIVE`, `VERIFIED`, `EXPIRED`, `REVOKED` |
| `verification_code_expires_at` | `TIMESTAMPTZ` | NULL | Optional expiry |
| `name` | `VARCHAR(255)` | NOT NULL | Legal/display name |
| `logo_file_id` | `UUID` | FK → `files(id)` | Replaces base64 logo duplication |
| `email`, `phone`, `website`, `country`, `address` | `VARCHAR/TEXT` | NULL | Contact info |
| `tin_number` | `VARCHAR(100)` | UNIQUE (partial, lower) | Tax ID |
| `business_types` | `TEXT[]` | DEFAULT `'{}'` | Retail, Wholesale, etc. |
| `custom_business_type` | `VARCHAR(160)` | NULL | Custom type if selected |
| `subscription_plan` | `VARCHAR(64)` | NOT NULL | `Standard`, `Professional`, `Enterprise` |
| `subscription_start_date` | `DATE` | NULL | Start date |
| `subscription_expiry_date` | `DATE` | NULL | Expiry date |
| `subscription_status` | `VARCHAR(20)` | CHECK | `ACTIVE`, `EXPIRED`, `SUSPENDED` |
| `status` | `VARCHAR(20)` | CHECK | `ACTIVE`, `INACTIVE` |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | Audit timestamps |

#### 2. `files` (Binary Assets — replaces IndexedDB `blobs`)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NULL | NULL for platform assets |
| `storage_key` | `TEXT` | UNIQUE, NOT NULL | Object storage / local disk path |
| `checksum_sha256` | `CHAR(64)` | NOT NULL | Deduplication hash |
| `mime_type` | `VARCHAR(120)` | NOT NULL | `image/png`, `application/pdf`, etc. |
| `size_bytes` | `BIGINT` | NOT NULL CHECK (> 0) | |
| `original_name` | `VARCHAR(255)` | NULL | |
| `uploaded_by` | `UUID` | FK → `users(id)` NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | |

#### 3. `locations` (Unified Branches, Stores & Warehouses)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NOT NULL | UNIQUE `(company_id, id)` for composite FKs |
| `parent_id` | `UUID` | FK → `locations(company_id, id)` NULL | Store belongs to Branch |
| `location_type` | `VARCHAR(20)` | CHECK | `BRANCH`, `STORE`, `WAREHOUSE` |
| `code` | `VARCHAR(64)` | NOT NULL | UNIQUE `(company_id, location_type, code)` |
| `name` | `VARCHAR(255)` | NOT NULL | |
| `store_type` | `VARCHAR(100)` | NULL | e.g. `General` |
| `address` | `TEXT` | NULL | |
| `manager_party_id` | `UUID` | FK → `parties(company_id, id)` NULL | Responsible employee |
| `is_default` | `BOOLEAN` | DEFAULT FALSE | Default branch/store |
| `status` | `VARCHAR(20)` | CHECK | `ACTIVE`, `INACTIVE` |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### 4. `departments`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NOT NULL | UNIQUE `(company_id, id)` |
| `name` | `VARCHAR(160)` | NOT NULL | UNIQUE `(company_id, LOWER(name))` |
| `manager_party_id` | `UUID` | FK → `parties(company_id, id)` NULL | |
| `restrict_to_recommended` | `BOOLEAN` | DEFAULT FALSE | Limits role grants to department `permission_rules` |
| `is_active` | `BOOLEAN` | DEFAULT TRUE | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

---

### Domain B — Unified Identity, Auth, Sessions & Security

#### 5. `users` (Unified Company Users + Super Admins)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NULL | NULL iff `account_type = 'SUPER_ADMIN'` |
| `party_id` | `UUID` | FK → `parties(company_id, id)` NULL | Links employee record (no duplicated name/phone/photo!) |
| `account_type` | `VARCHAR(24)` | CHECK | `SUPER_ADMIN`, `COMPANY_USER` |
| `username` | `VARCHAR(120)` | NOT NULL | Scoped unique: `(company_id, lower)` or global for `SUPER_ADMIN` |
| `email` | `VARCHAR(255)` | NULL | Scoped unique where not null |
| `display_name` | `VARCHAR(255)` | NOT NULL | Used when no linked `party_id` |
| `password_hash` | `TEXT` | NOT NULL | Argon2id or bcrypt hash (never plaintext) |
| `password_changed_at` | `TIMESTAMPTZ` | NOT NULL | |
| `failed_login_attempts` | `SMALLINT` | DEFAULT 0 | Lockout protection |
| `locked_until` | `TIMESTAMPTZ` | NULL | Account lockout expiry |
| `last_login_at` | `TIMESTAMPTZ` | NULL | |
| `status` | `VARCHAR(20)` | CHECK | `ACTIVE`, `INACTIVE` |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### 6. `sessions` (Unified Server-Managed Sessions)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `user_id` | `UUID` | FK → `users(id)` ON DELETE CASCADE | |
| `company_id` | `UUID` | FK → `companies(id)` NULL | NULL for `SUPER_ADMIN` |
| `account_type` | `VARCHAR(24)` | CHECK | `SUPER_ADMIN`, `COMPANY_USER` |
| `token_hash` | `CHAR(64)` | UNIQUE, NOT NULL | SHA-256 / HMAC of opaque cookie token |
| `csrf_token_hash` | `CHAR(64)` | NOT NULL | Bound CSRF protection |
| `ip_address` | `VARCHAR(64)` | NOT NULL DEFAULT `''` | |
| `user_agent` | `TEXT` | NOT NULL DEFAULT `''` | |
| `last_activity_at` | `TIMESTAMPTZ` | NOT NULL | |
| `idle_expires_at` | `TIMESTAMPTZ` | NOT NULL | Rolling idle timeout |
| `absolute_expires_at` | `TIMESTAMPTZ` | NOT NULL | Hard session max lifetime |
| `revoked_at` | `TIMESTAMPTZ` | NULL | Logout / reset / suspend revocation |
| `revoked_reason` | `VARCHAR(80)` | NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | |

#### 7. `auth_challenges` (Unified OTP, Reset Token & Setup Challenges)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `user_id` | `UUID` | FK → `users(id)` ON DELETE CASCADE | |
| `company_id` | `UUID` | FK → `companies(id)` NULL | |
| `challenge_type` | `VARCHAR(32)` | CHECK | `PASSWORD_RESET_OTP`, `EMAIL_VERIFY`, `INITIAL_SETUP` |
| `otp_hash` | `CHAR(64)` | NULL | HMAC of 6-digit OTP |
| `reset_token_hash` | `CHAR(64)` | UNIQUE (partial) | Single-use post-OTP reset token hash |
| `attempts` | `SMALLINT` | DEFAULT 0 | Max attempts enforced |
| `max_attempts` | `SMALLINT` | DEFAULT 5 | |
| `expires_at` | `TIMESTAMPTZ` | NOT NULL | Short OTP expiry (5–10 min) |
| `reset_expires_at` | `TIMESTAMPTZ` | NULL | Short reset token expiry |
| `resend_available_at` | `TIMESTAMPTZ` | NULL | Resend cooldown |
| `verified_at`, `used_at`, `revoked_at` | `TIMESTAMPTZ` | NULL | Lifecycle timestamps |
| `request_ip` | `VARCHAR(64)` | NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | |

#### 8. `password_history`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `user_id` | `UUID` | FK → `users(id)` ON DELETE CASCADE | |
| `password_hash` | `TEXT` | NOT NULL | Prevents password reuse |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | |

---

### Domain C — Unified RBAC (Zero Duplication)

#### 9. `roles` (Platform + Company Roles in ONE Table)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NULL | NULL iff `scope = 'PLATFORM'` |
| `scope` | `VARCHAR(20)` | CHECK | `PLATFORM`, `COMPANY` |
| `slug` | `VARCHAR(120)` | NOT NULL | Scoped unique |
| `name` | `VARCHAR(160)` | NOT NULL | e.g. `System Administrator`, `PLATFORM_OWNER` |
| `description` | `TEXT` | DEFAULT `''` | |
| `is_built_in` | `BOOLEAN` | DEFAULT FALSE | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### 10. `permissions` (Global Module × Action Catalog)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `category_id` | `VARCHAR(80)` | NOT NULL | `platform`, `system-settings`, `business-libraries`, `trade-elements`, `business-entities`, `sales`, `inventory-operations`, `reports` |
| `module_id` | `VARCHAR(120)` | NOT NULL | UNIQUE `(module_id, action)` |
| `module_name` | `VARCHAR(160)` | NOT NULL | Display label |
| `action` | `VARCHAR(24)` | CHECK | `view`, `create`, `edit`, `delete`, `approve`, `reject`, `print`, `export`, `manage`, `configure` |
| `description` | `TEXT` | DEFAULT `''` | |

#### 11. `role_assignments` (Unifies User Roles + Department Default Roles)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NULL | NULL only for `SUPER_ADMIN` |
| `role_id` | `UUID` | FK → `roles(id)` ON DELETE CASCADE | |
| `user_id` | `UUID` | FK → `users(id)` ON DELETE CASCADE | NULL if department assignment |
| `department_id` | `UUID` | FK → `departments(id)` ON DELETE CASCADE | NULL if user assignment |
| `assigned_by` | `UUID` | FK → `users(id)` NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | |
| *Constraint* | `CHECK` | `num_nonnulls(user_id, department_id) = 1` | Exactly one target! |

#### 12. `permission_rules` (Unifies Role Grants + Dept Restrictions + User Overrides)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NULL | |
| `permission_id` | `UUID` | FK → `permissions(id)` ON DELETE CASCADE | |
| `role_id` | `UUID` | FK → `roles(id)` ON DELETE CASCADE | Role permission grant |
| `department_id` | `UUID` | FK → `departments(id)` ON DELETE CASCADE | Department recommended limit |
| `user_id` | `UUID` | FK → `users(id)` ON DELETE CASCADE | Individual override |
| `effect` | `VARCHAR(10)` | CHECK | `ALLOW`, `DENY` |
| `updated_by` | `UUID` | FK → `users(id)` NULL | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
| *Constraint* | `CHECK` | `num_nonnulls(role_id, department_id, user_id) = 1` | Exactly one target! |

---

### Domain D — Master Data (Single Table Per Concept)

#### 13. `reference_items` (ALL 14 Misc Libraries + ALL Categories in ONE Table)
Covers `UOM`, `CURRENCY`, `PAYMENT_METHOD`, `COUNTRY_LANGUAGE`, `GENDER`, `RELIGION`, `EMPLOYEE_ID_TYPE`, `PERSONAL_ID_TYPE`, `BUSINESS_TYPE`, `ORG_ID_TYPE`, `ORG_UNIT_TYPE`, `VOUCHER_TYPE`, `ACTIVITY_TYPE`, `CART`, `ITEM_CATEGORY`, `PRODUCT_CATEGORY`, `SERVICE_CATEGORY`, `EMPLOYEE_CATEGORY`, `CUSTOMER_CATEGORY`, `SUPPLIER_CATEGORY`.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NULL | NULL = global default template |
| `ref_type` | `VARCHAR(48)` | NOT NULL | Discriminator listed above |
| `code` | `VARCHAR(64)` | NOT NULL | UNIQUE `(COALESCE(company_id, nil_uuid), ref_type, UPPER(code))` |
| `name` | `VARCHAR(255)` | NOT NULL | |
| `parent_id` | `UUID` | FK → `reference_items(id)` NULL | Base UOM or parent category |
| `numeric_factor` | `NUMERIC(18,6)` | NULL | UOM conversion factor / currency decimals |
| `symbol` | `VARCHAR(16)` | NULL | Currency/UOM symbol (`Br`, `kg`, `m²`) |
| `category_label` | `VARCHAR(120)` | NULL | Sub-group (e.g. `Bank Payments`, `Weight`) |
| `is_default` | `BOOLEAN` | DEFAULT FALSE | e.g. `ETB` base currency |
| `extra` | `JSONB` | DEFAULT `'{}'` | Rare fields (`dialingCode`, `officialLanguage`, etc.) |
| `status` | `VARCHAR(20)` | CHECK | `ACTIVE`, `INACTIVE` |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### 14. `trade_elements` (Unified Items + Products + Services)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NOT NULL | UNIQUE `(company_id, id)` |
| `element_type` | `VARCHAR(16)` | CHECK | `ITEM`, `PRODUCT`, `SERVICE` |
| `code` | `VARCHAR(64)` | NOT NULL | UNIQUE `(company_id, element_type, code)` |
| `local_code`, `international_code`, `barcode` | `VARCHAR(100)` | NULL | Optional identifiers |
| `name` | `VARCHAR(255)` | NOT NULL | |
| `description` | `TEXT` | NULL | |
| `category_id` | `UUID` | FK → `reference_items(id)` NULL | Category |
| `uom_id` | `UUID` | FK → `reference_items(id)` NULL | Unit of Measurement |
| `image_file_id` | `UUID` | FK → `files(id)` NULL | Replaces base64 |
| `cost_price`, `selling_price` | `NUMERIC(18,4)` | DEFAULT 0 | Money |
| `price_type` | `VARCHAR(20)` | CHECK | `BEFORE_VAT`, `AFTER_VAT`, `EXEMPT` |
| `tax_rate` | `NUMERIC(7,4)` | DEFAULT 15 | e.g. `15.0000` (VAT 15%) |
| `min_stock`, `max_stock`, `reorder_level` | `NUMERIC(18,4)` | NULL | Only relevant for stocked types |
| `track_inventory` | `BOOLEAN` | DEFAULT TRUE | `FALSE` for `SERVICE` |
| `expiry_date` | `DATE` | NULL | Optional default/batch expiry |
| `status` | `VARCHAR(20)` | CHECK | `ACTIVE`, `INACTIVE` |
| `extra` | `JSONB` | DEFAULT `'{}'` | Rare extension attributes |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### 15. `parties` (Unified Employees + Customers + Suppliers)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NOT NULL | UNIQUE `(company_id, id)` |
| `party_type` | `VARCHAR(16)` | CHECK | `EMPLOYEE`, `CUSTOMER`, `SUPPLIER` |
| `entity_kind` | `VARCHAR(20)` | CHECK | `PERSONAL`, `ORGANIZATIONAL` |
| `code` | `VARCHAR(64)` | NOT NULL | UNIQUE `(company_id, party_type, code)` |
| `category_id` | `UUID` | FK → `reference_items(id)` NULL | Party category |
| `department_id` | `UUID` | FK → `departments(company_id, id)` NULL | For `EMPLOYEE` |
| `photo_file_id` | `UUID` | FK → `files(id)` NULL | |
| `title` | `VARCHAR(24)` | NULL | `Mr.`, `Ms.`, etc. |
| `first_name`, `middle_name`, `last_name` | `VARCHAR(120)` | NULL | Personal parties |
| `organization_name`, `trade_name` | `VARCHAR(255)` | NULL | Organizational parties |
| `display_name` | `VARCHAR(255)` | NOT NULL | Canonical name (single source of truth) |
| `id_type_id` | `UUID` | FK → `reference_items(id)` NULL | Fayda ID, TIN, Passport, etc. |
| `id_number`, `tin_number` | `VARCHAR(100)` | NULL | Tax / identification |
| `email`, `mobile_phone`, `country`, `city`, `address` | `VARCHAR/TEXT` | NULL | Contact |
| `position`, `employment_date`, `date_of_birth`, `nationality` | `VARCHAR/DATE` | NULL | Employee-specific |
| `status` | `VARCHAR(20)` | CHECK | `ACTIVE`, `INACTIVE` |
| `extra` | `JSONB` | DEFAULT `'{}'` | Rare extension attributes |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

---

### Domain E — Unified Operations, Vouchers, Payments & Inventory

#### 16. `vouchers` (ALL 12 Sales & Inventory Operations in ONE Table)
Covers: `CASH_SALE`, `CREDIT_SALE`, `SALES_RETURN`, `PURCHASE_ORDER`, `GOODS_RECEIVING`, `STORE_REQUEST`, `STORE_ISSUE`, `STORE_TRANSFER`, `STORE_RETURN`, `STOCK_ADJUSTMENT`, `ITEM_CONSUMPTION`, `OPENING_BALANCE`.
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NOT NULL | UNIQUE `(company_id, id)` |
| `voucher_type` | `VARCHAR(32)` | CHECK | One of the 12 types above |
| `voucher_number` | `VARCHAR(80)` | NOT NULL | UNIQUE `(company_id, voucher_number)` |
| `parent_voucher_id` | `UUID` | FK → `vouchers(company_id, id)` NULL | Return→Sale, GRV→PO, Issue→Request, etc. |
| `voucher_date` | `DATE` | NOT NULL | |
| `due_date` | `DATE` | NULL | Credit sales / PO expected delivery |
| `party_id` | `UUID` | FK → `parties(company_id, id)` NULL | Customer / Supplier / Employee |
| `department_id` | `UUID` | FK → `departments(company_id, id)` NULL | Requesting / consuming dept |
| `source_location_id` | `UUID` | FK → `locations(company_id, id)` NULL | Store / Issuing / Source store |
| `dest_location_id` | `UUID` | FK → `locations(company_id, id)` NULL | Destination store (transfers) |
| `currency_id` | `UUID` | FK → `reference_items(id)` NULL | Defaults to company base currency |
| `subtotal`, `discount_total`, `tax_total`, `grand_total`, `paid_total` | `NUMERIC(18,4)` | DEFAULT 0 | Calculated totals (`outstanding = grand_total - paid_total`) |
| `status` | `VARCHAR(24)` | CHECK | `DRAFT`, `PENDING`, `ORDERED`, `APPROVED`, `REJECTED`, `COMPLETED`, `CANCELLED` |
| `reason`, `remarks` | `TEXT` | NULL | |
| `prepared_by`, `checked_by`, `approved_by` | `UUID` | FK → `users(id)` NULL | Approval workflow signatures |
| `extra` | `JSONB` | DEFAULT `'{}'` | Rare module-specific fields |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### 17. `voucher_lines` (ONE Line Table for All Vouchers)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NOT NULL | UNIQUE `(company_id, id)` |
| `voucher_id` | `UUID` | FK → `vouchers(company_id, id)` ON DELETE CASCADE | |
| `trade_element_id` | `UUID` | FK → `trade_elements(company_id, id)` NOT NULL | |
| `uom_id` | `UUID` | FK → `reference_items(id)` NULL | |
| `quantity` | `NUMERIC(18,4)` | NOT NULL CHECK (>= 0) | |
| `damaged_quantity` | `NUMERIC(18,4)` | DEFAULT 0 | Used in `GOODS_RECEIVING` |
| `system_quantity`, `physical_quantity` | `NUMERIC(18,4)` | NULL | Used in `STOCK_ADJUSTMENT` |
| `unit_price`, `discount_amount`, `tax_rate`, `tax_amount`, `line_total` | `NUMERIC(18,4)` | DEFAULT 0 | |
| `batch_number` | `VARCHAR(100)` | NULL | |
| `expiry_date` | `DATE` | NULL | |
| `item_condition` | `VARCHAR(24)` | NULL | `GOOD`, `DAMAGED`, `LOST` (`STORE_RETURN`) |
| `extra` | `JSONB` | DEFAULT `'{}'` | |

#### 18. `payments` (Settling Credit/Cash Sales, POs, Refunds)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NOT NULL | |
| `voucher_id` | `UUID` | FK → `vouchers(company_id, id)` NOT NULL | |
| `payment_method_id` | `UUID` | FK → `reference_items(id)` NOT NULL | Cash, Telebirr, CBE Birr, Cheque, Bank, etc. |
| `direction` | `VARCHAR(10)` | CHECK | `IN` (receipt), `OUT` (payout/refund) |
| `amount` | `NUMERIC(18,4)` | NOT NULL CHECK (> 0) | |
| `payment_date` | `DATE` | NOT NULL | |
| `reference_no` | `VARCHAR(120)` | NULL | Bank/Telebirr transaction ref |
| `recorded_by` | `UUID` | FK → `users(id)` NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | |

#### 19. `stock_balances` & 20. `stock_movements`
> **Note:** `stock_balances` is a materialized current-state cache per `(location, element)` for O(1) lookup, while `stock_movements` is the immutable audit ledger.

**`stock_balances`**
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `company_id` | `UUID` | PK part, FK → `companies(id)` | |
| `location_id` | `UUID` | PK part, FK → `locations(company_id, id)` | |
| `trade_element_id` | `UUID` | PK part, FK → `trade_elements(company_id, id)` | |
| `quantity` | `NUMERIC(18,4)` | NOT NULL DEFAULT 0 | Current on-hand |
| `avg_unit_cost` | `NUMERIC(18,4)` | NOT NULL DEFAULT 0 | Valuation |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

**`stock_movements`** (append-only ledger)
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK | |
| `company_id` | `UUID` | FK → `companies(id)` NOT NULL | |
| `location_id` | `UUID` | FK → `locations(company_id, id)` NOT NULL | |
| `trade_element_id` | `UUID` | FK → `trade_elements(company_id, id)` NOT NULL | |
| `voucher_line_id` | `UUID` | FK → `voucher_lines(company_id, id)` NULL | Traceable source |
| `movement_type` | `VARCHAR(20)` | CHECK | `IN`, `OUT`, `TRANSFER_IN`, `TRANSFER_OUT`, `ADJUST`, `REVERSAL` |
| `quantity_delta` | `NUMERIC(18,4)` | NOT NULL | Signed (`+` or `-`) |
| `balance_after` | `NUMERIC(18,4)` | NOT NULL | Running balance snapshot |
| `unit_cost` | `NUMERIC(18,4)` | DEFAULT 0 | |
| `movement_date` | `DATE` | NOT NULL | |
| `note` | `TEXT` | NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | |

---

### Domain F — System Operations (Compact Supporting Tables)

| Table | Purpose | Key Columns |
|---|---|---|
| **`company_settings`** | Replaces 5 settings tables (`GENERAL`, `PREFERENCES`, `MODULES`, `NOTIFICATIONS`, `SECURITY`, `CALENDAR`) | `PK (company_id, setting_group, setting_key)`, `value JSONB`, `updated_by`, `updated_at` |
| **`code_sequences`** | Atomic numbering for vouchers & entity codes (fixes shared `SRT` prefix) | `PK (company_id, scope_key)`, `prefix`, `next_number BIGINT`, `padding SMALLINT` |
| **`workspace_items`** | Unified `TASK`, `MESSAGE`, `NOTIFICATION` | `id`, `company_id`, `item_type`, `recipient_user_id`, `sender_user_id`, `subject`, `body`, `status`, `is_read`, `due_date`, `created_at` |
| **`audit_logs`** | Unified Company Activity Log + Super Admin Audit Log | `id`, `company_id NULL`, `user_id NULL`, `action`, `module_name`, `resource_type`, `resource_id`, `status`, `metadata JSONB`, `ip_address`, `user_agent`, `created_at` |
| **`email_delivery_logs`** | Safe email delivery tracking (never stores OTPs) | `id`, `company_id NULL`, `user_id NULL`, `recipient_email`, `template`, `provider`, `provider_message_id`, `status`, `error_summary`, `created_at` |
| **`backup_jobs`** | `Backup & Restore` history & payload | `id`, `company_id`, `job_type` (`EXPORT`/`RESTORE`), `status`, `file_id FK → files`, `created_by`, `created_at` |

*(Strict count: 20 core domain tables + 6 compact system/ops tables = **26 total tables** — zero overlapping concepts!)*

---

## 4. Key Multi-Tenant & Deduplication Rules

1. **Composite Tenant Foreign Keys:** Every tenant table declares `UNIQUE (company_id, id)`. Child tables reference `(company_id, parent_id)` so PostgreSQL itself **physically blocks** cross-company references (e.g., Company A's voucher can never link to Company B's item or customer).
2. **Row-Level Security (RLS):** Enabled on all tenant-scoped tables using `app.current_company_id` (same pattern as your existing [007_company_tenant_rls.sql](file:///e:/nexora-setey-collabration/NEXORA-Backend/database/migrations/007_company_tenant_rls.sql)).
3. **Scoped Uniqueness:** Two companies can freely share the same `username`, `email`, `code`, or `voucher_number`.
4. **Single Source of Truth for User Profile Data:** Employee `full_name`, `phone`, `department`, and `photo` live in `parties` — `users` links via `party_id` instead of copying those columns.
5. **No Duplicate Voucher Tables:** Cash Sales, Credit Sales, Returns, POs, Goods Receiving, Store Issues/Transfers/Returns, Stock Adjustments, Consumption, and Beginning Balance ALL use `vouchers` + `voucher_lines` with distinct `voucher_type` keys in `code_sequences` (solving the `sales-return` vs `store-return` shared `SRT` prefix collision).
6. **Zero Redundant Lookups:** Currencies, UOMs, Payment Methods, Categories, IDs, Countries, Gender, Religion, Business Types, Org Unit Types, Activities, and Carts ALL live in `reference_items`.

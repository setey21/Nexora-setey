# NEXORA — Complete Project Documentation

> **Smart Business & Inventory Management System**
> Version `1.0.0` | React + Vite frontend | Express/PostgreSQL authentication and platform APIs | Browser-stored ERP operational data

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Tech Stack & Dependencies](#2-tech-stack--dependencies)
3. [Project Structure](#3-project-structure)
4. [Quick Start & Deployment](#4-quick-start--deployment)
5. [Architecture Overview](#5-architecture-overview)
6. [Routing & Access Modes](#6-routing--access-modes)
7. [Authentication & Multi-Tenancy](#7-authentication--multi-tenancy)
8. [Role-Based Access Control (RBAC)](#8-role-based-access-control-rbac)
9. [Company Preferences & Module Toggles](#9-company-preferences--module-toggles)
10. [Modules Reference](#10-modules-reference)
    - [Core Workspace Pages](#101-core-workspace-pages)
    - [Business Libraries](#102-business-libraries)
    - [Business Operations & Vouchers](#103-business-operations--vouchers)
    - [Stock Movement Engine](#104-stock-movement-engine)
    - [Reports & Exports](#105-reports--exports)
    - [System Settings](#106-system-settings)
    - [Super Admin Platform Portal](#107-super-admin-platform-portal)
11. [Data Persistence & Storage Reference](#11-data-persistence--storage-reference)
12. [Utilities & Shared Components](#12-utilities--shared-components)
13. [Localization (Ethiopian Context)](#13-localization-ethiopian-context)
14. [Security Notes & Known Limitations](#14-security-notes--known-limitations)
15. [Related Documentation](#15-related-documentation)

---

## 1. Project Overview

**NEXORA** is a browser-based **Business & Inventory Management System** built as a single-page application (SPA) with React and Vite. It supports:

- **Multi-tenant company management** via a dedicated Super Admin platform portal and Company Verification Codes (CVC).
- **Business libraries** for Trade Elements (Items, Products, Services), Business Entities (Employees, Customers, Suppliers), and Miscellaneous reference data (Stores, Units of Measurement, Currencies, Payment Methods, etc.).
- **Voucher-driven business operations** across Sales (Cash Sales, Credit Sales, Sales Return) and Inventory (Purchase Order, Goods Receiving, Store Request, Store Issue, Store Transfer, Store Return, Stock Adjustment, Item Consumption, Beginning Balance).
- **Automatic stock balance and movement ledger tracking** with reversal support.
- **Executive and analytical reporting** with interactive charts (`recharts`), A4 print previews, PDF export (`jspdf` + `jspdf-autotable`), and Excel export (`xlsx`).
- **Fine-grained RBAC** (12 built-in roles, 10 permission actions, department-level constraints, and per-user overrides).
- **Ethiopian localization**, including dual Gregorian (GC) / Ethiopian (EC) calendar conversion, ETB base currency formatting, Ethiopian payment methods (Telebirr, CBE Birr, etc.), and Ethiopian identification types (Fayda ID, TIN, etc.).

> **Architecture note:** Authentication, server-managed sessions, platform administration, password recovery, and password security use the Express/PostgreSQL backend in `NEXORA-Backend/`. Most operational ERP modules still use browser storage (`localStorage` and `IndexedDB`) and are not yet backed by the server database.

---

## 2. Tech Stack & Dependencies

Defined in [package.json](file:///e:/nexora-setey-collabration/NEXORA/package.json):

| Package | Version | Purpose |
|---|---|---|
| `react` / `react-dom` | `latest` | UI framework |
| `react-router-dom` | `latest` | Client-side routing (`BrowserRouter`) |
| `vite` | `latest` | Dev server & production bundler |
| `@fontsource-variable/inter` | `5.3.1` | Self-hosted Inter variable font |
| `lucide-react` | `1.88.0` | Icon library |
| `recharts` | `latest` | Dashboard & report charts (Area, Bar, Line, Pie/Donut) |
| `jspdf` & `jspdf-autotable` | `latest` | Client-side PDF generation & table export |
| `xlsx` | `latest` | Client-side Excel (`.xlsx`) export |

---

## 3. Project Structure

```text
NEXORA/
├── index.html                        # HTML entry point, inline SVG favicon, no-cache headers
├── package.json                      # Dependencies & npm scripts
├── vite.config.js                    # Vite dev/preview server & Vercel flag config
├── vercel.json                       # SPA fallback rewrite rule for Vercel
├── database-docs/                    # Audited persistence documentation
│   ├── NEXORA_ACTUAL_DATABASE_ERD.md
│   ├── NEXORA_DATABASE_RELATIONSHIPS.md
│   ├── NEXORA_DATABASE_SCHEMA_SUMMARY.md
│   └── NEXORA_DATABASE_TABLE_REFERENCE.md
└── src/
    ├── main.jsx                      # App bootstrap, font/CSS imports, global error listeners
    ├── App.jsx                       # Route definitions, lazy loading, auth & session gates
    ├── styles.css                    # Main application stylesheet (1,104 lines)
    ├── styles-report.css             # Report & print stylesheet (50 lines)
    ├── layouts/
    │   └── Layout.jsx                # Sidebar navigation, topbar, dual-calendar header, profile menu
    ├── services/
    │   └── storage.js                # Persistence, IndexedDB blobs, RBAC, tenancy, seed data, IDs
    ├── utils/
    │   ├── calendar.js               # Gregorian ↔ Ethiopian calendar conversion
    │   ├── reporting.js              # Report metadata, date presets, sales/purchase aggregators
    │   └── vouchers.js               # Voucher prefixes, sequences, totals, payment methods
    ├── components/
    │   ├── AppFooter.jsx             # Login & corporate workspace footer
    │   ├── ModuleErrorBoundary.jsx   # React error boundary for lazy-loaded modules
    │   ├── ProfessionalReportPreview.jsx  # Printable A4 management report overlay
    │   ├── TradeElements.jsx         # Searchable combobox selector for items/products/services
    │   ├── VoucherItemEntry.jsx      # Line-item entry form with live stock projection
    │   └── VoucherPreview.jsx        # Printable A4 voucher document preview
    └── pages/
        ├── Login.jsx                 # Company login (CVC + credentials + virtual keyboard)
        ├── SuperAdmin.jsx            # Platform Super Admin login & company management portal
        ├── Dashboard.jsx             # KPI cards & 12-month Recharts visualizations
        ├── CalendarPage.jsx          # Interactive GC / EC / Dual calendar view
        ├── ActivityLog.jsx           # Searchable/filterable audit log with PDF/Excel/Print
        ├── Security.jsx              # Current user password change screen
        ├── SystemSettings.jsx        # Settings hub & 10 sub-sections
        ├── CompanyPreferences.jsx    # Business type wizard & per-module activation toggles
        ├── AccessManagement.jsx      # Users, Roles/Permission Matrix, Department Management
        ├── SystemLibrary.jsx         # CRUD UI for Item, Product, Service, Employee, Customer, Supplier
        ├── MiscLibrary.jsx           # CRUD UI for Store & Unit of Measurement (+ reference defs)
        ├── ProfessionalReports.jsx   # 4 executive/financial/inventory analytical reports
        └── GenericModule.jsx         # Dynamic module router, voucher engine, backup, legacy reports
```

---

## 4. Quick Start & Deployment

### Scripts

Run from inside `e:\nexora-setey-collabration\NEXORA`:

```bash
# Install dependencies
npm install

# Start development server (0.0.0.0:5173, strict port)
npm run dev

# Build production bundle to dist/
npm run build

# Preview production build (0.0.0.0:4173, strict port, no-store headers)
npm run preview
```

### Authentication Setup

There are no default administrator credentials embedded in the frontend. Company and platform authentication use the backend API and its server-managed sessions. Bootstrap a platform Super Admin only through the backend seed environment variables (`SEED_SUPER_ADMIN_USERNAME`, `SEED_SUPER_ADMIN_PASSWORD`, and related identity fields); use a strong password and never commit credentials.

### Backend Setup

Run these commands from the repository root in PowerShell:

```powershell
cd NEXORA-Backend
npm install
Copy-Item .env.example .env
```

Set `DATABASE_URL`, `SESSION_SECRET` (at least 32 characters), the exact `FRONTEND_ORIGIN`, and the Brevo SMTP credentials in the backend `.env`. Configure `SEED_SUPER_ADMIN_*` values for the initial platform account. Never share or commit `.env`.

```powershell
npm run migrate
npm run seed
npm run dev
```

For optional demo-company seeding, set `SEED_DEMO_COMPANY_ADMIN_*`; the backend generates the CVC and stores it with the company. Do not configure a CVC in environment variables. Authorized Super Admins can view company CVCs in the platform portal.

Set `VITE_API_URL` in the frontend deployment environment to the backend origin. Password recovery requires working SMTP credentials; the backend intentionally returns a generic response for public recovery requests so account existence is not disclosed.

### Vercel Deployment

[vercel.json](file:///e:/nexora-setey-collabration/NEXORA/vercel.json) configures a catch-all rewrite so deep links resolve to `index.html` for React Router:

```json
{
  "rewrites": [
    { "source": "/(.*)", "destination": "/" }
  ]
}
```

[vite.config.js](file:///e:/nexora-setey-collabration/NEXORA/vite.config.js) exposes the build-time constant `__VERCEL_DEPLOYMENT__` based on `process.env.VERCEL === '1'`.

The frontend requires `VITE_API_URL` to be set in Vercel to the deployed backend origin. Do not use `localhost` or a guessed URL. Deploy the Express backend separately; the current catch-all rewrite serves the SPA for `/api/*` requests.

Configure the backend with `DATABASE_URL` (Neon connection string), `DATABASE_SSL=true`, a unique `SESSION_SECRET` of at least 32 characters, `NODE_ENV=production`, and `FRONTEND_ORIGIN` set to the exact deployed frontend origin. The backend sets Secure cookies automatically in production. For cross-site frontend/backend origins, set `SESSION_COOKIE_SAMESITE=none`; keep `SESSION_COOKIE_DOMAIN` unset unless both hosts share a cookie domain. CORS does not allow wildcard origins.

---

## 5. Architecture Overview

```mermaid
flowchart TD
    Browser["Browser Runtime"] --> Main["main.jsx (BrowserRouter)"]
    Main --> App["App.jsx (Session & Route Gate)"]
    App --> AuthAPI["NEXORA-Backend /api/v1"]
    AuthAPI --> PostgreSQL["PostgreSQL"]

    App -->|Unauthenticated| Login["Login.jsx (Company CVC)"]
    App -->|Unauthenticated| SALogin["SuperAdminLogin"]
    App -->|SUPER_ADMIN| SADash["SuperAdmin.jsx (Tenant Portal)"]
    App -->|Company User| Layout["Layout.jsx (Sidebar + Topbar)"]

    Layout --> Core["Core Pages (Dashboard, Calendar, ActivityLog, Security, Settings)"]
    Layout --> Generic["GenericModule.jsx (Module Dispatcher)"]

    Generic --> SysLib["SystemLibrary.jsx (Trade Elements & Entities)"]
    Generic --> MiscLib["MiscLibrary.jsx (Store, UOM)"]
    Generic --> Voucher["VoucherOperationModule (Sales & Inventory)"]
    Generic --> Reports["ProfessionalReports.jsx (4 Core Reports)"]
    Generic --> Inbox["Messages / Notifications / Backup"]

    Core --> Storage["services/storage.js"]
    Generic --> Storage
    Storage --> LS["localStorage (operational data & local settings)"]
    Storage --> IDB["IndexedDB (nexora-large-data / blobs)"]
    Storage --> SS["sessionStorage (non-authoritative UI cache)"]
```

Key architectural patterns:

- **Lazy loading & code splitting:** All major pages are loaded with `React.lazy()` wrapped in `ModuleErrorBoundary` + `Suspense`.
- **Cross-tab synchronization:** Listens to `window` `storage` events plus custom DOM events `nexora:company-preferences-updated` and `nexora:access-control-updated`.
- **In-memory cache + async blob offloading:** `storage.js` caches resolved tenant state in a `Map` (`resolvedDataCache`) and asynchronously migrates inline `data:image`, `data:application/pdf`, and `data:application/octet-stream` strings into IndexedDB, replacing them with `nexora-idb://<key>` references.

---

## 6. Routing & Access Modes

Managed in [App.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/App.jsx) using three session states:

### Unauthenticated

| Path | Component / Behavior |
|---|---|
| `/login` | `Login` (Company login with CVC) |
| `/super-admin/login` | `SuperAdminLogin` |
| `/super-admin`, `/platform-control-portal` | Redirects → `/super-admin/login` |
| `/`, `*` | Redirects → `/login` |

### Super Admin (`session.roleType === 'SUPER_ADMIN'`)

| Path | Component / Behavior |
|---|---|
| `/super-admin/dashboard` | `SuperAdmin` |
| `/`, `/login`, `/super-admin`, `/super-admin/login`, `/platform-control-portal`, `*` | Redirects → `/super-admin/dashboard` |

### Company User (`COMPANY_SYSTEM_ADMIN` / `COMPANY_USER`)

Wrapped in `Layout`:

| Path | Permission Check | Component |
|---|---|---|
| `/` | — | Redirects → `/dashboard` |
| `/dashboard` | `dashboard:view` | `Dashboard` |
| `/calendar` | `calendar:view` | `CalendarPage` |
| `/activity-log` | `activity-log:view` | `ActivityLog` |
| `/security` | `security:view` | `Security` |
| `/settings` | `settings:view` | `SystemSettings` (Hub) |
| `/settings/:section` | `settings-<section>:view` | `SystemSettings` (Section) |
| `/module/:moduleKey` | `<moduleKey>:view` + Company Preferences active check | `GenericModule` |
| `/super-admin*`, `*` | — | Redirects → `/dashboard` |

---

## 7. Authentication & Multi-Tenancy

### Company Verification Code (CVC)

- Every registered company receives:
  - A sequential Company ID: `NXR-0001`, `NXR-0002`, ...
  - A registration number: `1`, `2`, ... (formatted as `C001`, `C002`, ...)
  - A unique CVC: `NXR-XXXX-XXXX-C###` (generated by `generateCompanyVerificationCode()`)
- Login (`validateCompanyLogin`) checks:
  1. Company exists by CVC (or legacy ID fallback).
  2. Company `status === 'Active'`.
  3. Subscription is not `'Suspended'`, `'Expired'`, or past `subscriptionExpiryDate`.
  4. User exists in that company's tenant storage and credentials match.
  5. User is not marked inactive (`isActive !== false` and `status !== 'Inactive'`).

### Tenant Storage Isolation

- Default tenant (`NXR-0001`, `AMAN INFOTECH`): stored under `nexora_data`.
- Additional tenants (`NXR-0002`, ...): stored under `nexora_tenant_<companyId>`.
- Sessions live in `sessionStorage` under `nexora_session`.

---

## 8. Role-Based Access Control (RBAC)

Implemented in [storage.js](file:///e:/nexora-setey-collabration/NEXORA/src/services/storage.js) and managed via [AccessManagement.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/AccessManagement.jsx).

### Permission Actions (10)

`view` · `create` · `edit` · `delete` · `approve` · `reject` · `print` · `export` · `manage` · `configure`

### Built-In Roles (12)

| Role | Default Scope |
|---|---|
| `Super Administrator` | Full permissions on all modules & actions |
| `System Administrator` | Full permissions on all modules & actions |
| `General Manager` | Core ops, libraries, reports (`view`, `create`, `edit`, `approve`, `reject`, `print`, `export`) |
| `Finance Manager` | Sales, PO, entities, financial reports (`view`, `create`, `edit`, `approve`, `reject`, `print`, `export`) |
| `Accountant` | Sales, PO, entities, financial reports (`view`, `create`, `edit`, `print`, `export`) |
| `Sales Manager` | Trade elements, customers, sales, exec reports (`view`, `create`, `edit`, `approve`, `reject`, `print`, `export`) |
| `Sales Officer` | Trade elements, customers, cash/credit sales (`view`, `create`, `edit`, `print`) |
| `Inventory Manager` | Items/products, suppliers, stores, inventory ops & stock report (incl. `delete`, `approve`, `manage`) |
| `Inventory Officer` | Items/products, inventory vouchers (`view`, `create`, `edit`, `print`) |
| `HR Manager` | Dashboard, calendar, employees, user & department mgmt (`view`, `create`, `edit`, `manage`) |
| `Auditor` | Read-only audit/log/report/transaction access (`view`, `print`, `export`) |
| `Custom Role` | Configurable blank profile |

### Permission Resolution Order

`getEffectivePermissions(userOrUsername, data)` evaluates in this order:
1. If user is missing or inactive → **deny all**.
2. Combine union of permissions from all assigned roles (`roleIds` / `roles` / `role`).
3. If user has no explicit roles and belongs to a department → inherit `department.defaultRoleIds`.
4. If the department has `restrictToRecommended === true` → intersect with `department.recommendedPermissions`.
5. Apply per-user explicit overrides (`accessControl.userOverrides[username.toLowerCase()]`, tri-state: inherit / allow / deny).

### Password Policy

Configurable in **Settings → Security & User Management**:
- `minLength` (clamped between `8` and `64`, default `8`)
- `requireUppercase` (default `false`)
- `requireNumber` (default `false`)
- `requireSymbol` (default `false`)

---

## 9. Company Preferences & Module Toggles

Managed in [CompanyPreferences.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/CompanyPreferences.jsx):

- **Business Types:** Retail, Wholesale, Manufacturing, Service, Trading, Distribution, Mixed, Other / Custom.
- Selecting a business type presents a **suggested module changes modal** for review before applying.
- **16 toggleable modules** across 4 categories:
  - *Trade Elements:* `item`, `product`, `service`
  - *Business Entities:* `customer`, `supplier`
  - *Sales Operations:* `cash-sales`, `credit-sales`, `sales-return`
  - *Inventory Operations:* `purchase-order`, `goods-receiving`, `store-request`, `store-issue`, `store-transfer`, `store-return`, `stock-adjustment`, `item-consumption`
- **Safe deactivation:** Warns when related records exist; hiding a module **preserves all existing records**.
- **Calendar format:** Global default mode (`both`, `gc`, or `ec`).

---

## 10. Modules Reference

### 10.1 Core Workspace Pages

- **Dashboard** ([Dashboard.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/Dashboard.jsx)):
  - KPI cards: Minimum Stock alerts, Expired Items (+ expiring within 30 days), Sales Total & transaction count.
  - 12-month charts: *Sales Performance* (AreaChart), *Inventory Overview* (Donut PieChart by status: Available, Low stock, Expired, Out of stock), *Inventory Movement* (Received vs. Issued BarChart).
  - Auto-formats amounts using the active base currency in `miscLibraries.currencies`.
- **Calendar** ([CalendarPage.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/CalendarPage.jsx)):
  - Interactive monthly grid with `Gregorian`, `Ethiopian`, and `Both` toggle, month/year dropdowns, and `Today` button.
- **Activity Log** ([ActivityLog.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/ActivityLog.jsx)):
  - Paginated (50 rows/page) audit trail filtered by search, user, department, module, action, status, and date range.
  - Supports PDF, Excel, and Print export (permission-gated).
- **Security** ([Security.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/Security.jsx)):
  - Change password form validating old password, policy requirements, and confirmation.
- **Messages & Notifications** (`SimpleInbox` in [GenericModule.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/GenericModule.jsx)):
  - Operational alerts automatically generated by `refreshNotifications()` for minimum stock, item expiry (≤ 30 days), and pending tasks.

### 10.2 Business Libraries

Handled by [SystemLibrary.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/SystemLibrary.jsx) (with **Property** and **Category** tabs, auto-generated business IDs `<PREFIX>-C###-00001`):

| Module Key | Prefix | Data Section | Notes |
|---|---|---|---|
| `item` | `ITEM` | `items` | Stock thresholds, expiry, tax, UOM, pricing, barcode |
| `product` | `PROD` | `products` | Cost/selling price, VAT type, UOM, barcode |
| `service` | `SERV` | `services` | Service pricing, local/international codes |
| `employee` | `EMP` | `employees` | Personal details, Fayda ID, department, linked user account creation |
| `customer` | `CUS` | `customers` | Personal or Organizational, TIN, category, contact details |
| `supplier` | `SUP` | `suppliers` | Personal or Organizational, TIN, category, contact details |

Handled by [MiscLibrary.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/MiscLibrary.jsx):

- Active in sidebar: `misc-store` (**Store**, IDs `STO-0001`...) and `misc-unit-of-measurement` (**Unit of Measurement**, 23 seeded units).
- Defined in `libraryDefinitions` & seed data, currently displaying a `COMING SOON` placeholder when routed in `GenericModule.jsx`: `misc-cart`, `misc-countries-languages`, `misc-currency` (15 seeded currencies, ETB base), `misc-voucher`, `misc-activity`, `misc-payment-methods`, and inquiry libraries (`gender`, `employee-identification`, `personal-identification-type`, `religion`, `business-type`, `organization-identification-type`, `organization-unit-type`).

### 10.3 Business Operations & Vouchers

Handled by `VoucherOperationModule` in [GenericModule.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/GenericModule.jsx) with prefixes/numbering from [vouchers.js](file:///e:/nexora-setey-collabration/NEXORA/src/utils/vouchers.js).

Format: `<PREFIX>-<COMPANY_CODE>-<5_DIGIT_SEQ>` (e.g., `CS-C001-00001`), persisted in `localStorage` under `nexora_voucher_sequences`.

| Module Key | Prefix | Data Section | Stock Effect |
|---|---|---|---|
| `cash-sales` | `CS` | `sales` | `sale` (−qty) |
| `credit-sales` | `CRS` | `creditSales` | `sale` (−qty) |
| `sales-return` | `SRT` | `salesReturns` | — *(configured without `stockEffect`)* |
| `purchase-order` | `POV` | `purchaseOrders` | — |
| `goods-receiving` | `GRV` | `goodsReceipts` | `receive` (+qty − damaged) |
| `store-request` | `SRV` | `storeRequests` | — |
| `store-issue` | `SIV` | `storeIssues` | `issue` (−qty) |
| `store-transfer` | `STV` | `storeTransfers` | `transfer` (−source, +destination) |
| `store-return` | `SRT` | `storeReturns` | `return` (+qty) |
| `stock-adjustment` | `SAD` | `stockAdjustments` | `adjust` (physical − system) |
| `item-consumption` | `ICV` | `consumptions` | `consume` (−qty) |
| `opening-balance` | — (`REF`) | `openingBalances` | `opening` (+qty) |

> **Note:** Both `sales-return` and `store-return` currently share the voucher prefix `SRT`.

### 10.4 Stock Movement Engine

Implemented in `applyStockEffect` and `reverseStockEffect` in [GenericModule.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/GenericModule.jsx#L1050-L1113):

- Updates `data.stockBalances` keyed by `(item, store)`.
- Prepends ledger entries to `data.stockMovements` with `date`, `reference`, `item`, `uom`, `store`, `description`, `received`, `issued`, and running `balance`.
- `transfer` creates paired `transfer-out` and `transfer-in` movement entries.
- `receive` adds only accepted quantity (`quantity - damagedQuantity`).
- `reverseStockEffect` cleanly negates prior stock changes and records a `Reversal: <effect>` movement.

### 10.5 Reports & Exports

Primary reports in [ProfessionalReports.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/ProfessionalReports.jsx) (configured in [reporting.js](file:///e:/nexora-setey-collabration/NEXORA/src/utils/reporting.js)):

| Report ID | Title | Category | Layout |
|---|---|---|---|
| `report-executive-dashboard` | Executive Dashboard | Management | `dashboard` |
| `report-consolidated-business-performance` | Consolidated Business Performance | Management | `dashboard` |
| `report-financial-position` | Financial Position Report | Financial | `financial` |
| `report-inventory-stock` | Inventory & Stock Report | Inventory | `analytical` |

Common features: date presets (`today`, `yesterday`, `this-week`, `this-month`, `this-year`), branch/category/product filters, period comparison, search/sort/pagination (20 rows/page), row drill-down, printable A4 preview (`ProfessionalReportPreview`), and Excel/PDF export.

Additional consolidated/legacy report views remain inside [GenericModule.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/GenericModule.jsx) (e.g., `report-stocks` with tabs for Stock Balance, Bin Cards, Stock Ledger, Minimum Stock, Expiry Report, and Beginning Balance).

### 10.6 System Settings

Hub in [SystemSettings.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/pages/SystemSettings.jsx) with 10 sections:

1. `general-settings` — Company profile (name, branch, phone, email, website, TIN, address)
2. `security-user-management` — Local permission profiles/password policy plus backend account lookup, recovery invitations, reset history, and session revocation
3. `roles-permissions` — Interactive role matrix editor (`RolesPermissionsPanel`)
4. `department-management` — Department setup, manager, default roles & restriction mode (`DepartmentManagementPanel`)
5. `system-licence-subscription` — Local demonstration licence notice
6. `company-preferences` — Business type wizard & module toggles
7. `notification-settings` — Toggle low stock, expiry, and pending task alerts
8. `backup-restore` — JSON export, JSON import/restore, and clear demo data (`BackupPanel`)
9. `audit-logs` — Embedded `ActivityLog` scoped to `settings-audit-logs`
10. `system-information` — App version, browser language, local data size (KB)

### 10.7 Super Admin Platform Portal

Implemented in [SuperAdmin.jsx](./src/pages/SuperAdmin.jsx):

- `/super-admin/login` authenticates through the backend Super Admin endpoint; the backend session and `/api/v1/auth/me` are the source of truth.
- `/super-admin/dashboard` is protected by the restored server session and provides database-backed overview, company management, registration, CVC, System Administrator, and account-setting sections.
- Platform APIs live under `/api/v1/platform`. All routes require the server-managed Super Admin session; mutations also require the CSRF token from the `nexora_csrf` cookie and enforce the existing platform RBAC permissions.
- Company registration creates the business, its Administration department, existing company RBAC roles, initial System Administrator, password policy, password history, and audit event in one transaction. It creates no demo company data.
- Existing business status supports `Active` and `Inactive`; subscription status supports `Active`, `Expired`, and `Suspended`. Deactivation, subscription suspension/expiry, and admin deactivation revoke affected company-user sessions.
- Password reset never sets or returns a temporary plaintext password. Super Admins must re-enter their current password before sending an OTP to a company user's registered email or revoking that user's sessions.
- The Company Users & Administrators section searches platform company users by name, username, email, company, and status; password reset history is read from the existing security audit log.
- CVCs are generated server-side and are available only in the authenticated Verification Codes section. Company records and dashboard metrics come from PostgreSQL, not the legacy browser storage.

Platform API request examples (use your own authorized account; never place real credentials in documentation or source control):

```http
POST /api/v1/auth/super-admin/login
Content-Type: application/json

{"identifier":"<platform-super-admin-username-or-email>","password":"<platform-super-admin-password>"}
```

```http
POST /api/v1/platform/companies
Content-Type: application/json
X-CSRF-Token: <value-of-nexora_csrf-cookie>

{
  "name": "Example Company",
  "branch": "Main Branch",
  "email": "contact@example.test",
  "phone": "+0000000000",
  "country": "Example Country",
  "businessType": "Trading",
  "tinNumber": "",
  "subscriptionPlan": "Standard",
  "subscriptionStartDate": null,
  "subscriptionExpiryDate": null,
  "subscriptionStatus": "Active",
  "status": "Active",
  "systemAdminFullName": "Example Administrator",
  "systemAdminUsername": "company-admin",
  "systemAdminEmail": "admin@example.test",
  "initialPassword": "<strong-unique-password>"
}
```

The browser/Postman client must retain the session cookie returned by login and send the CSRF cookie value in `X-CSRF-Token` for POST/PATCH requests. Set `VITE_API_URL` to the actual deployed backend origin and configure that exact frontend origin in the backend CORS allowlist.

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/v1/auth/super-admin/login` | Authenticate `{ "identifier": "<username-or-email>", "password": "<password>" }` |
| `GET` | `/api/v1/platform/dashboard` | Live company, subscription, and business-type counts |
| `GET` | `/api/v1/platform/companies?page=1&pageSize=20&search=` | Search/filter/paginate companies |
| `GET` | `/api/v1/platform/companies/:companyId` | Read one company record for editing |
| `POST` | `/api/v1/platform/companies` | Register company and initial System Administrator |
| `PATCH` | `/api/v1/platform/companies/:companyId` | Edit company, contact, logo, TIN, or subscription details |
| `PATCH` | `/api/v1/platform/companies/:companyId/status` | Activate/deactivate a company or change subscription status |
| `GET` | `/api/v1/platform/verification-codes` | Read current company CVCs |
| `GET` | `/api/v1/platform/company-admins?page=1&pageSize=20&search=` | Search company users and administrators |
| `PATCH` | `/api/v1/platform/company-admins/:userId/status` | Activate/deactivate a company user |
| `POST` | `/api/v1/platform/company-admins/:userId/password-reset` | Email recovery OTP; requires `{ "currentPassword": "..." }` |
| `GET` | `/api/v1/platform/company-admins/:userId/password-reset-history` | Read a user's password security audit history |
| `POST` | `/api/v1/platform/company-admins/:userId/revoke-sessions` | Revoke sessions; requires Super Admin password re-entry |
| `GET`, `PATCH` | `/api/v1/platform/account` | Read or update the current Super Admin profile |
| `PATCH` | `/api/v1/platform/account/password` | Change the current Super Admin password |
| `POST` | `/api/v1/auth/logout` | Revoke the current session |

### 10.8 Password Recovery and Management APIs

The backend uses opaque server-managed sessions, PostgreSQL's existing `password_reset_challenges`, `password_history`, `sessions`, and `audit_logs` tables, HMAC-hashed OTP/reset tokens, and the configured Brevo SMTP provider. No duplicate JWT, token, history, or audit tables are introduced.

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/v1/auth/forgot-password` | Request recovery using company CVC + email/username, or Super Admin email/username |
| `POST` | `/api/v1/auth/resend-reset-otp` | Resend a code after the server-enforced cooldown |
| `POST` | `/api/v1/auth/verify-reset-otp` | Verify a six-digit OTP and receive a short-lived reset token |
| `POST` | `/api/v1/auth/reset-password` | Set a strong new password, record history/audit, revoke all sessions |
| `POST` | `/api/v1/auth/change-password` | Change the authenticated user's password after current-password verification |
| `GET` | `/api/v1/admin/users` | Search/paginate company users, protected by company RBAC and tenant scope |
| `POST` | `/api/v1/admin/users/:userId/password-reset` | Send a company-scoped user's recovery instructions |
| `GET` | `/api/v1/admin/users/:userId/password-reset-history` | Read tenant-scoped password security history |
| `POST` | `/api/v1/admin/users/:userId/revoke-sessions` | Revoke sessions for a tenant-scoped user |

Public recovery requests always return the same generic response for matching and non-matching accounts. OTPs expire in 5–10 minutes, can be attempted a limited number of times, are single-use, and are invalidated when resent. Reset and change passwords require at least 12 characters with uppercase/lowercase letters, a number, and a symbol; recent-password reuse is checked against the existing history table. Configure SMTP before deployment; public requests do not expose delivery/account status.

For manual API workflows, import [`NEXORA-Backend/postman/password-recovery.postman_collection.json`](../NEXORA-Backend/postman/password-recovery.postman_collection.json). Set the collection variables locally and retrieve the OTP from the configured mailbox; do not save real OTPs, reset tokens, cookies, or passwords in shared environments.

---

## 11. Data Persistence & Storage Reference

### `localStorage` Keys

| Key | Contents |
|---|---|
| `nexora_data` | Main application JSON for default tenant (`NXR-0001`) |
| `nexora_tenant_<companyId>` | Isolated JSON state for each additional registered company |
| `nexora_companies` | Array of registered company metadata & subscription objects |
| `nexora_last_company_id` | Last authenticated company ID (used on Login screen) |
| `nexora_voucher_sequences` | Per-company, per-operation voucher sequence counters |
| `nexora_business_sequences` | Per-company, per-prefix entity/library ID sequence counters |

### `sessionStorage` Key

| Key | Contents |
|---|---|
| `nexora_session` | Non-authoritative UI cache only; authentication is verified by the HttpOnly server session cookie and `/api/v1/auth/me`. |

### `IndexedDB` Database

| Property | Value |
|---|---|
| Database Name | `nexora-large-data` |
| Version | `1` |
| Object Store | `blobs` (out-of-line string keys, no `keyPath`, no secondary indexes) |
| Key Format | `nexora-<fnv1a-hex-hash>-<dataUrl-length>` |
| Value Type | Browser `Blob` (image, PDF, or octet-stream) |
| JSON Reference Format | `nexora-idb://<key>` |

### Top-Level Collections in Tenant JSON (`seedData`)

`company`, `users`, `employees`, `customers`, `suppliers`, `items`, `products`, `services`, `sales`, `creditSales`, `salesVouchers`, `salesAdjustments`, `salesReturns`, `purchaseOrders`, `goodsReceipts`, `storeRequests`, `storeIssues`, `storeTransfers`, `storeReturns`, `stockAdjustments`, `consumptions`, `stockBalances`, `stockMovements`, `openingBalances`, `tasks`, `messages`, `notifications`, `activities`, `stores`, `settings`, `accessControl`, `companyPreferences`, `systemLibrary`, `miscLibraries`.

---

## 12. Utilities & Shared Components

| File | Key Exports / Role |
|---|---|
| [src/utils/calendar.js](file:///e:/nexora-setey-collabration/NEXORA/src/utils/calendar.js) | `ethiopianMonths`, `gregorianToEthiopian(date)` (JDN-based conversion anchored at `2026-09-11` GC = `2019-01-01` EC) |
| [src/utils/vouchers.js](file:///e:/nexora-setey-collabration/NEXORA/src/utils/vouchers.js) | `VOUCHER_PREFIXES`, `ETHIOPIAN_PAYMENT_METHODS`, `generateVoucherNumber()`, `calculateOperationTotals()`, `getLoggedInEmployee()` |
| [src/utils/reporting.js](file:///e:/nexora-setey-collabration/NEXORA/src/utils/reporting.js) | `REPORTS`, `reportById()`, `presetDates()`, `inDateRange()`, `allSales()`, `allPurchases()`, `stockCost()`, `customerOutstanding()`, `moneyValue()`, `quantityValue()` |
| [src/components/TradeElements.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/components/TradeElements.jsx) | Portal-rendered searchable combobox (`TradeElementSelector`) with keyboard navigation |
| [src/components/VoucherItemEntry.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/components/VoucherItemEntry.jsx) | Multi-line voucher entry table with live available/projected stock calculation & edit/remove actions |
| [src/components/VoucherPreview.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/components/VoucherPreview.jsx) | A4 portrait/landscape printable voucher with company header, line table, totals & signature blocks |
| [src/components/ProfessionalReportPreview.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/components/ProfessionalReportPreview.jsx) | A4 printable management report overlay with KPIs, metadata, table & signatures |
| [src/components/ModuleErrorBoundary.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/components/ModuleErrorBoundary.jsx) | Graceful error UI with Retry button and dev-only stack details |
| [src/components/AppFooter.jsx](file:///e:/nexora-setey-collabration/NEXORA/src/components/AppFooter.jsx) | Shared login copyright footer and corporate workspace status footer |

---

## 13. Localization (Ethiopian Context)

- **Dual Calendar:** Topbar header and Calendar page show Gregorian (`GC`) and Ethiopian (`EC`) dates using Amharic month names (`መስከረም`–`ጳጉሜ`, including Pagume leap year rules).
- **Currency:** Default base currency is Ethiopian Birr (`ETB`, symbol `Br`, 2 decimals), with 14 additional seeded currencies.
- **Payment Methods:** Includes `Cash`, `Bank Transfer`, `Bank Deposit`, `Cheque`, `Mobile Money`, `Telebirr`, `CBE Birr`, `POS`, and `Other`.
- **Identity & Compliance:** Built-in support for `TIN`, `VAT 15%`, `Fayda ID`, `CBE Till`, Ethiopian phone dialing code (`+251`), and business types (`PLC`, `S.C.`, `LLC`, `NGO`, etc.).

---

## 14. Security Notes & Known Limitations

1. **Legacy company demonstration storage:** Existing ERP modules still use browser storage for some company operational data; this is separate from Super Admin platform company records and authentication. The platform management API treats PostgreSQL as authoritative. Sign-in passwords are never saved in browser storage; startup migration strips legacy password fields from local user and employee records.
2. **Authentication:** Platform and company authentication use the Express backend, bcrypt password hashes, HttpOnly server-managed session cookies, CSRF protection, and database-backed session validation.
3. **Browser-scoped data:** Data does not sync across devices or browsers unless exported and imported via **Backup & Restore** JSON files.
4. **Backend tests:** Run `npm test` from `NEXORA-Backend/`; tests cover password policy, recovery input validation, and company-admin authorization. A live recovery acceptance run additionally requires a reachable PostgreSQL database and configured SMTP mailbox.
5. **Password recovery delivery:** Recovery depends on valid Brevo SMTP settings. Failed deliveries are written to `email_delivery_logs`; public recovery responses remain generic to prevent account enumeration. Super Admin initiated actions surface delivery failures to the authenticated administrator.
6. **Miscellaneous library pages:** Only `Store` and `Unit of Measurement` are wired to active UI routes; other `misc-*` keys defined in `MiscLibrary.jsx` currently render a `COMING SOON` placeholder in `GenericModule.jsx`.
7. **Shared voucher prefix:** `sales-return` and `store-return` both use `SRT` in `VOUCHER_PREFIXES` (though their sequences are keyed separately by operation).

---

## 15. Related Documentation

Detailed persistence audit documents exist in `database-docs/`:

- [NEXORA_DATABASE_SCHEMA_SUMMARY.md](file:///e:/nexora-setey-collabration/NEXORA/database-docs/NEXORA_DATABASE_SCHEMA_SUMMARY.md)
- [NEXORA_ACTUAL_DATABASE_ERD.md](file:///e:/nexora-setey-collabration/NEXORA/database-docs/NEXORA_ACTUAL_DATABASE_ERD.md)
- [NEXORA_DATABASE_RELATIONSHIPS.md](file:///e:/nexora-setey-collabration/NEXORA/database-docs/NEXORA_DATABASE_RELATIONSHIPS.md)
- [NEXORA_DATABASE_TABLE_REFERENCE.md](file:///e:/nexora-setey-collabration/NEXORA/database-docs/NEXORA_DATABASE_TABLE_REFERENCE.md)

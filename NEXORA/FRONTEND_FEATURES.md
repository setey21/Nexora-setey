# NEXORA — Complete Frontend Features Specification

> **Purpose:** Pure frontend feature inventory of `NEXORA/` (every page, tab, field, action, filter, validation rule, calculation, export, and `authApi.js` contract) to help you design and verify your database tables and backend endpoints.
> **Scope:** Frontend features only — no SQL or backend schema included here.

---

## 1. Two Separate Portals & Routing

| Portal | Routes | Features |
|---|---|---|
| **Public / Unauthenticated** | `/login` | Company Workspace login (`CVC` + username + password, virtual keyboard, show/hide password, Forgot Password link) |
| | `/forgot-password` (also via `?accountType=SUPER_ADMIN`) | Password recovery wizard: Request OTP / reset link → Verify 6-digit OTP → Reset Password |
| | `/super-admin/login` (alias `/platform-control-portal`) | Separate Super Admin login (username/email + password, show/hide, Forgot Password link) |
| **Super Admin Portal** | `/super-admin/dashboard` | 9 platform sections (see Section 2) |
| **Company Workspace** | `/dashboard` | KPIs + 3 Recharts charts |
| | `/calendar` | Gregorian / Ethiopian / Dual calendar grid |
| | `/activity-log` | Searchable, filterable, paginated audit trail + exports |
| | `/security` | Current user Change Password form |
| | `/settings` & `/settings/:section` | 10 System Settings sections |
| | `/module/:moduleKey` | Trade Elements, Business Entities, Misc Libraries, Sales & Inventory Vouchers, Reports, Inbox/Notifications, Backup |

- Session restoration on page load via `restoreSession(routePreference)` (`SUPER_ADMIN` vs `COMPANY_USER`).
- Listens for `nexora:session-expired` event to force logout and redirect to the matching login page.
- Topbar displays Company Name, Branch, dual **GC / EC** today dates, nav links (`Dashboard`, `Calendar`, `Activity Log`, `Security`), unread **Messages** & **Notifications** badges, and **Profile menu** (photo upload ≤ 2 MB image, Settings, Backup & Restore, Logout).

---

## 2. Super Admin Portal Features (`SuperAdmin.jsx`)

9 top-level views inside `/super-admin/dashboard`:

| View ID | Label | Features, Fields & Actions |
|---|---|---|
| `overview` | Dashboard Overview | Platform KPI cards & summary metrics (`getPlatformDashboard`) |
| `companies` | Company Management | Search/filter companies, View company details, View company activity & audit logs, Edit company info, Activate / Deactivate / Suspend company |
| `subscriptions` | Subscriptions | Filter subscriptions, Update company subscription plan (`Standard`, `Professional`, `Enterprise`), start date, expiry date, subscription status (`Active`, `Expired`, `Suspended`) |
| `platform-settings` | Platform Settings | Read & update global platform settings (`getPlatformSettings`, `updatePlatformSettings`) |
| `register` | Register New Company | Form: Company Name\*, Logo (image upload), Email, Phone, Address, Country, Business Type, TIN Number, Subscription Plan, Start Date, Expiry Date, Subscription Status, Company Status, System Admin Full Name\*, Username\*, Email, Initial Password\* |
| `codes` | Verification Codes | List Company Verification Codes (`C###` + `NXR-XXXX-XXXX-C###`), Copy CVC button |
| `admins` | Company System Admins | List/filter all tenant System Admins, Status toggle (`Active`/`Inactive`), **Initial Password Re-Create** confirmation flow (requires current Super Admin password / confirmation), View password history, Revoke admin sessions |
| `permissions` | Roles & Permissions | View platform roles (`PLATFORM_OWNER`, `PLATFORM_ADMIN`, `SUPPORT_ADMIN`) and update role permission codes (`getPlatformRolesAndPermissions`, `updatePlatformRolePermissions`) |
| `account` | Account Settings | View/update Super Admin profile (`getPlatformAccount`, `updatePlatformAccount`), Change Super Admin password (`changePlatformPassword`) |

---

## 3. Authentication & Account Security Features

### Company Login (`Login.jsx`)
- **Inputs:** Company Verification Code (`CVC`, auto-uppercased, `NXR-XXXX-XXXX-C###`), Username, Password (toggle show/hide).
- **Extras:** On-screen virtual keyboard (QWERTY + digits + Shift + Space + Backspace + Enter), company logo/name display, error banner, link to Password Recovery.

### Password Recovery (`PasswordRecovery.jsx`)
- **Two modes** (`accountType`): `COMPANY_USER` (CVC + identifier) and `SUPER_ADMIN` (identifier + reset link via `?token=`).
- **3-step UI:**
  1. `request` — Request OTP (company) or reset link (Super Admin). Generic non-enumerating success notice.
  2. `otp` — Enter 6-digit OTP, countdown timers for **code expiration** (default 10 min) and **resend cooldown** (default 60 s), **Resend Code** button.
  3. `reset` — New Password + Confirm New Password, show/hide toggle, live strength checklist:
     - ≥ 12 characters
     - Uppercase and lowercase letters
     - At least 1 number
     - At least 1 symbol

### Change Password (`Security.jsx`)
- **Inputs:** Current Password, New Password, Confirm New Password (toggle show/hide).
- **Live checklist:** same 4 rules (≥ 12 chars, upper+lower, number, symbol).
- **Behavior:** Checks password history on backend and revokes other active sessions (`revokeOtherSessions: true`).

---

## 4. Dashboard & Core Workspace Pages

### Dashboard (`Dashboard.jsx`)
- **KPI Cards (3):**
  1. `Minimum Stock` — count of items where `minimumStock > totalStockAcrossStores`
  2. `Expired Items` — count expired + subtitle count expiring within 30 days
  3. `Sales Total` — sum of non-cancelled Cash + Credit sales formatted in base currency + unique transaction count
- **Charts (3, Recharts, last 12 months):**
  1. *Sales Performance* — AreaChart of monthly sales value
  2. *Inventory Overview* — Donut PieChart of items + products by status (`Available`, `Low stock`, `Expired`, `Out of stock`)
  3. *Inventory Movement* — Grouped BarChart of monthly `received` vs `issued` units
- **Action:** Refresh button + cross-tab `storage` listener.

### Calendar (`CalendarPage.jsx`)
- Toggle modes: **Gregorian (`gc`)**, **Ethiopian (`ec`)**, **Both (`both`)**.
- Navigation: Previous/Next year (`‹‹`/`››`), Previous/Next month (`‹`/`›`), Month dropdown, Year dropdown (±10 yrs), **Today** button.
- Saves selected calendar mode to settings.

### Activity Log (`ActivityLog.jsx`)
- **Table columns:** User (Display Name + Username), Department, Activity, Module, Action, Date, Time, Status.
- **Filters:** Free-text search, User, Department, Module, Action, Status, Date From, Date To.
- **Pagination:** 50 rows/page.
- **Actions (permission-gated):** Export **PDF**, Export **Excel (`.xlsx`)**, **Print**.

### Messages & Notifications (`SimpleInbox` in `GenericModule.jsx`)
- List messages / notifications, unread badge count in topbar, mark read, compose message (Messages).
- Auto-generated alert types: **Minimum stock alert**, **Expired item / Expiry alert (≤ 30 days)**, **Pending task**.

---

## 5. System Settings (`SystemSettings.jsx` — 10 Sections)

| Section Key | Title | Features & Fields |
|---|---|---|
| `general-settings` | General Settings | Company Name\*, Business Branch, Phone, Email, Website, Tax Identification Number (TIN), Address |
| `security-user-management` | Security & User Management | **User Management Panel** (search, filter by dept/role/status, Create/Edit user: Username, Display Name, Department, Link Employee Profile, Status, Password, Assigned Roles checkboxes; View Profile + effective permissions; Per-user tri-state Permission Overrides: inherit / Allow / Deny; Password reset request, password history, revoke sessions) + **Password Policy** (min length `8–64`, require uppercase, require number, require symbol) |
| `roles-permissions` | Roles & Permissions | Select role (12 built-ins + custom), Create custom role, Delete unassigned custom role, Edit name/description, Copy from another role, Reset to default, Assigned users count, Interactive **Permission Matrix** (module × 10 actions with Select All / Deselect All) |
| `department-management` | Department Management | Search/filter Active/Inactive, Create/Edit/Deactivate department: Name, Status, Manager (employee), Assigned Employees checkboxes, Default Roles checkboxes, **"Restrict access to recommended permissions"** toggle, Recommended Department Permission Matrix |
| `system-licence-subscription` | System Licence & Subscription | Licence status display panel |
| `company-preferences` | Company Preferences | Multi-select **Business Types** (Retail, Wholesale, Manufacturing, Service, Trading, Distribution, Mixed, Other/Custom + custom input) with **suggested-module confirmation modal**; Toggle 16 modules Active/Inactive (with dependency warning, never deletes data); Bulk actions: Save, Cancel, Activate All, Deactivate All, Restore Defaults; Shared Calendar Format (`both`/`gc`/`ec`) |
| `notification-settings` | Notification Settings | Toggle alerts: Minimum stock alerts, Item expiry alerts, Pending task alerts |
| `backup-restore` | Backup & Restore | API-backed (`getCompanyBackups`, `createCompanyBackup`, `downloadCompanyBackup`, `restoreCompanyBackup`, `restoreSavedCompanyBackup`): Create backup, List backup history, Download backup, Upload JSON & restore, Restore from saved backup |
| `audit-logs` | Audit Logs | Reuses `ActivityLog` scoped to `settings-audit-logs` permissions |
| `system-information` | System Information | App name, version (`1.0.0`), environment, company, browser language, data size |

### RBAC Model Used Throughout Frontend
- **10 Actions:** `view`, `create`, `edit`, `delete`, `approve`, `reject`, `print`, `export`, `manage`, `configure`.
- **12 Built-in Roles:** `Super Administrator`, `System Administrator`, `General Manager`, `Finance Manager`, `Accountant`, `Sales Manager`, `Sales Officer`, `Inventory Manager`, `Inventory Officer`, `HR Manager`, `Auditor`, `Custom Role`.
- **7 Categories / 58 Modules:** System Settings (18), Business Libraries (17), Trade Elements (3), Business Entities (2), Sales (3), Inventory Operations (8), Reports (4). *(Plus `HR Manager` default list references `report-employee`.)*

---

## 6. Business Libraries (`SystemLibrary.jsx` & `MiscLibrary.jsx`)

### A. System Libraries (all have **Property** & **Category** tabs, search, CRUD, auto ID `<PREFIX>-C###-00001`)

| Module Key | Prefix | Form Fields |
|---|---|---|
| `item` | `ITEM` | Code, Barcode (with scan slot), Name\*, Category\*, UOM\*, Tax (`VAT 15%`, etc.)\*, Cost, Selling Price\*, Price Type (`After VAT` / etc.)\*, State (`Active`/`Inactive`)\*, Description, Min/Max Stock, Reorder Level, Expiry Date, Registration Date |
| `product` | `PROD` | Same structure as Item (Code, Barcode, Name\*, Category\*, UOM\*, Tax\*, Cost, Selling Price\*, Price Type\*, State\*, Description) |
| `service` | `SERV` | Code, Local Code, International Code, Name\*, Category\*, UOM (`Service`), Tax\*, Cost, Selling Price\*, Price Type\*, State\*, Description |
| `employee` | `EMP` | Code, Title, First Name, Middle Name, Last Name, Full Name, DOB, Nationality (`Ethiopian`), Marital Status, ID Type (`Fayda` etc.), ID Number, Department, Position, Mobile Phone, Email, State. **Special feature:** when Category is `USER`, shows **User Account creation fields** (username/password/role link)! |
| `customer` | `CUS` | Code, Party Type (`Personal` / `Organizational`), Title + First/Middle/Last Name *or* Organization Name + Trade Name + Org Type (`PLC` etc.), Category, Mobile Phone, Email, Country (`Ethiopia`), City, TIN Number, State |
| `supplier` | `SUP` | Same structure as Customer (with supplier categories: Local, International, Manufacturer, Distributor, Wholesaler, Service) |

**Library Property Settings (per module):** `allowDuplicateName`, `categoryDepth`, `defaultState`, `defaultTax`, `maintainCase`, `defaultDocument`, `defaultUOM`, `requiredFields`, plus configurable `fieldFormats` (visible, width, align, search, format).

**Category Manager:** Create/edit/delete/toggle categories per module (used in Item/Product/Service/Employee/Customer/Supplier dropdowns).

### B. Miscellaneous Libraries (`MiscLibrary.jsx`)
- **Active in Sidebar:**
  - `misc-store` (**Store**, `STO-0001`...): Code\*, Name\*, Store Type\*, Location, Manager (Employee), Description, Status\*.
  - `misc-unit-of-measurement` (**UOM**, 23 seeded units): Code\*, Name\*, Symbol\*, Category\* (`Count`, `Weight`, `Volume`, `Length`, `Packaging`, etc.), Description, Base Unit, Conversion Factor, Status\*.
- **Defined in `MiscLibrary.jsx` (currently routed to `COMING SOON` placeholder in `GenericModule.jsx`):**
  - `misc-cart`, `misc-countries-languages`, `misc-currency` (base currency, symbol, decimalPlaces, 15 seeded currencies), `misc-voucher`, `misc-activity`, `misc-payment-methods` (11 seeded methods), `misc-inquiry-gender`, `misc-inquiry-employee-identification`, `misc-inquiry-personal-identification-type`, `misc-inquiry-religion`, `misc-inquiry-business-type`, `misc-inquiry-organization-identification-type`, `misc-inquiry-organization-unit-type`.

---

## 7. Business Operations / Vouchers (`GenericModule.jsx`, `VoucherItemEntry.jsx`, `VoucherPreview.jsx`)

All 12 operational modules share:
- **List view:** Search, Status filter, PDF/Excel/Print exports, `+ New`, View/Edit, Delete, Preview (A4 printable document).
- **Header fields:** Auto-generated **Voucher Number** (`<PREFIX>-C###-00001`), **Voucher Date** (default today), **Remarks**, plus module-specific header fields below.
- **Line-item entry (`VoucherItemEntry.jsx`):**
  - Shows **Selected Store** & live **Available Stock**
  - Searchable **Trade Element Finder** (items + products + services via `TradeElementSelector`)
  - Auto-fills UOM, Unit Price/Cost, Tax Rate %
  - Editable Qty, Unit Price/Cost, Discount, Tax Rate %, module extra fields (`damagedQuantity`, `systemQuantity`, `physicalQuantity`)
  - Live **Line Total** & **Projected Balance After**
  - Add / Edit / Remove lines (merges duplicate lines only when price/discount/tax match)
- **Per-Operation Settings Modal (`OperationSettingsModal`):** `taxEnabled`, `defaultTaxRate`, `taxMode` (`Exclusive`/`Inclusive`), `discountEnabled`, `defaultWarehouse`, `printPreview`, `showLogo`, `showTax`, `showDiscount`.
- **A4 Printable Voucher (`VoucherPreview.jsx`):** Company header/logo/TIN, voucher metadata, line table, totals summary, signature blocks (`Prepared By`, `Checked By`, `Approved By`, `Received By`), Portrait or Landscape.
- **Payment methods (`ETHIOPIAN_PAYMENT_METHODS`):** `Cash`, `Bank Transfer`, `Bank Deposit`, `Cheque`, `Mobile Money`, `Telebirr`, `CBE Birr`, `POS`, `Other`.

| Module Key | Prefix | Header / Line Fields | Stock Impact |
|---|---|---|---|
| `cash-sales` | `CS` | Customer, Payment Method, Amount Paid; Lines: Item, Qty, Unit Price, Discount, Tax | Decreases stock (`sale`) |
| `credit-sales` | `CRS` | Customer, Payment Method, Due Date, Amount Paid; Lines: Item, Qty, Unit Price, Discount, Tax | Decreases stock (`sale`) |
| `sales-return` | `SRT` | Original Sales Reference, Customer, Return Reason, Refund Amount, Status (`Pending`/`Accepted`/`Rejected`); Lines: Item, Returned Qty | *(No stockEffect currently wired)* |
| `purchase-order` | `POV` | Supplier, Order Date, Expected Delivery, Status (`Pending`/`Ordered`/`Received`/`Cancelled`); Lines: Item, Qty, Unit Cost, Discount, Tax | None |
| `goods-receiving` | `GRV` | Purchase Order Ref, Supplier, Store, Batch Number, Expiry Date, Receiving Date; Lines: Item, Received Qty, Damaged Qty | Increases stock (`received − damaged`) |
| `store-request` | `SRV` | Department, Employee, Purpose, Remarks, Request Date, Status (`Pending`/`Approved`/`Rejected`); Lines: Item, Requested Qty | None |
| `store-issue` | `SIV` | Store Request Ref, Issuing Store, Department, Issuing Employee, Receiving Employee, Issue Date; Lines: Item, Issued Qty | Decreases stock (`issue`) |
| `store-transfer` | `STV` | Source Store, Destination Store, Transfer Reason, Authorized Employee, Transfer Date, Status (`Pending`/`Approved`/`Completed`); Lines: Item, Qty | `-qty` source / `+qty` dest |
| `store-return` | `SRT` | Original Issue Ref, Returning Employee, Store, Return Condition (`Good`/`Damaged`/`Lost`), Reason, Return Date; Lines: Item, Returned Qty | Increases stock (`return`) |
| `stock-adjustment` | `SAD` | Store, Reason, Adjustment Date, Authorized Employee, Status (`Pending`/`Approved`/`Rejected`); Lines: Item, System Qty, Physical Qty | Delta = `physical − system` |
| `item-consumption` | `ICV` | Department, Consumption Date, Purpose, Responsible Employee, Remarks; Lines: Item, Qty Consumed | Decreases stock (`consume`) |
| `opening-balance` | `REF` | Store, Date, Batch Number, Expiry Date; Lines: Item, Opening Qty, Unit Cost | Increases stock (`opening`) |

---

## 8. Reports (`ProfessionalReports.jsx` & `GenericModule.jsx`)

### Primary 4 Reports (Sidebar)
1. `report-executive-dashboard` — **Executive Dashboard** (`dashboard` layout)
2. `report-consolidated-business-performance` — **Consolidated Business Performance** (`dashboard` layout)
3. `report-financial-position` — **Financial Position Report** (`financial` layout)
4. `report-inventory-stock` — **Inventory & Stock Report** (`analytical` layout)

**Shared Report Controls:**
- Date presets: `today`, `yesterday`, `this-week`, `this-month`, `this-year` + custom `From` / `To`.
- Filters: `Branch`, `Business`, `Category`, `Product`.
- Period comparison (`comparison` + custom `comparisonFrom` / `comparisonTo`).
- Search, column sorting (asc/desc), pagination (20 rows/page), row drill-down detail modal, Refresh button.
- Outputs: A4 printable preview (`ProfessionalReportPreview` with KPIs, metadata, table, signatures), PDF export, Excel export.

### Additional / Legacy Stock Report Views in `GenericModule.jsx`
- `report-stocks` tabs: **Stock Balance**, **Bin Cards**, **Stock Ledger**, **Minimum Stock**, **Expiry Report**, **Beginning Balance**.

---

## 9. Existing `authApi.js` Endpoint Hooks Already Called by Frontend

Your frontend [authApi.js](file:///e:/nexora-setey-collabration/NEXORA/src/services/authApi.js) already exports these API groups:
- **Auth & Sessions:** `companyLogin`, `superAdminLogin`, `restoreSession`, `logout`, `changePassword`
- **Password Recovery:** `requestPasswordReset`, `resendPasswordResetOtp`, `verifyPasswordResetOtp`, `resetPassword`
- **Platform Super Admin:** `getPlatformDashboard`, `getPlatformSettings`/`updatePlatformSettings`, `getPlatformCompanies`/`getPlatformCompanyDetails`/`createPlatformCompany`/`updatePlatformCompany`/`updatePlatformCompanyStatus`, `getPlatformCompanyActivity`/`getPlatformCompanyAuditLogs`, `getPlatformSubscriptions`/`updatePlatformCompanySubscription`, `getPlatformVerificationCodes`, `getPlatformCompanyAdmins`/`updatePlatformCompanyAdminStatus`/`resetPlatformCompanyAdminPassword`/`getPlatformCompanyAdminPasswordHistory`/`revokePlatformCompanyAdminSessions`, `getPlatformAccount`/`updatePlatformAccount`/`changePlatformPassword`, `getPlatformRolesAndPermissions`/`updatePlatformRolePermissions`
- **Company Users & RBAC:** `getManagedUsers`, `getManagedUserOptions`, `createManagedUser`, `updateManagedUser`, `requestManagedUserPasswordReset`, `getManagedUserPasswordHistory`, `revokeManagedUserSessions`, `getCompanyRoles`, `getCompanyPermissions`, `createCompanyRole`, `updateCompanyRole`, `updateCompanyRolePermissions`
- **Company Settings & Dashboard:** `getCompanyDashboard`, `getCompanySetting`, `updateCompanySetting`
- **ERP Masters:** `getCompanyErpMasters`, `getAllCompanyErpMasters`, `createCompanyErpMaster`, `updateCompanyErpMaster`, `setCompanyErpMasterStatus`, `deactivateCompanyErpMaster`
- **Operational Records (Vouchers):** `getOperationalRecords`, `createOperationalRecord`, `updateOperationalRecord`, `deleteOperationalRecord`
- **Backups:** `getCompanyBackups`, `createCompanyBackup`, `downloadCompanyBackup`, `restoreCompanyBackup`, `restoreSavedCompanyBackup`

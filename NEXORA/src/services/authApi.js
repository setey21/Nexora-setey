const configuredApiBase = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '');
const API_BASE_URL = configuredApiBase || (import.meta.env.DEV ? 'http://localhost:4000' : '');
const CSRF_COOKIE_NAME = 'nexora_csrf';
export const AUTH_SESSION_EXPIRED_EVENT = 'nexora:session-expired';
export const AUTH_SESSION_UPDATED_EVENT = 'nexora:session-updated';

function handleExpiredSession(path, status, payload) {
  const isCompanyApi = path.startsWith('/api/v1/company/');
  const isSuperAdminApi = path.startsWith('/api/v1/super-admin/');
  const errorMessage = typeof payload?.error === 'string' ? payload.error : '';
  const sessionIsInvalid = status === 401 && [
    'Session is invalid or expired.',
    'Company authentication required.',
    'Super Admin authentication required.'
  ].includes(errorMessage);
  const accountIsInactive = status === 401 && errorMessage === 'Account is inactive.';
  const companyIsInactive = status === 403 && (
    payload?.code === 'COMPANY_ACCESS_BLOCKED' || payload?.code === 'COMPANY_MEMBERSHIP_INACTIVE'
    || errorMessage === 'Company or membership is inactive.'
  );

  if ((!isCompanyApi && !isSuperAdminApi) || (!sessionIsInvalid && !accountIsInactive && !companyIsInactive)
    || path.endsWith('/auth/me') || path.endsWith('/auth/logout')) return;

  sessionStorage.removeItem('nexora_session');
  sessionStorage.removeItem('nexora_session_type');
  window.dispatchEvent(new CustomEvent(AUTH_SESSION_EXPIRED_EVENT, {
    detail: { roleType: isSuperAdminApi ? 'SUPER_ADMIN' : 'COMPANY_USER' }
  }));
}

function csrfTokenFromCookie() {
  const prefix = `${CSRF_COOKIE_NAME}=`;
  const cookie = document.cookie.split('; ').find(value => value.startsWith(prefix));
  return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : '';
}

function requestHeaders(method, body) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrfToken = csrfTokenFromCookie();
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  }
  return headers;
}

function networkRequestError(path, cause) {
  const message = cause instanceof Error ? cause.message : 'No response was received.';
  const error = new Error(`Network request failed for ${path}: ${message}. Check the API server, CORS, and VITE_API_URL.`);
  error.name = 'ApiNetworkError';
  error.cause = cause;
  return error;
}

function httpRequestError(path, response, payload) {
  handleExpiredSession(path, response.status, payload);
  const validationMessage = Array.isArray(payload?.error)
    ? payload.error.map(issue => {
      const issuePath = Array.isArray(issue.path) ? issue.path.join('.') : '';
      return `${issuePath ? `${issuePath}: ` : ''}${issue.message || 'Invalid value.'}`;
    }).join(' ')
    : '';
  const message = typeof payload?.error === 'string'
    ? payload.error
    : payload?.error?.message || validationMessage;
  const error = new Error(message || `Request failed (${response.status}).`);
  error.status = response.status;
  error.requestId = payload?.requestId;
  return error;
}

async function fetchApi(path, method, body) {
  const url = API_BASE_URL ? `${API_BASE_URL}${path}` : path;
  try {
    return await fetch(url, {
      method,
      headers: requestHeaders(method, body),
      credentials: 'include',
      cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (error) {
    throw networkRequestError(path, error);
  }
}

async function request(path, { method = 'GET', body, raw = false } = {}) {
  const response = await fetchApi(path, method, body);
  if (response.status === 304) {
    throw httpRequestError(path, response, {
      error: 'Not Modified. Refresh the request without cached conditional headers.'
    });
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw httpRequestError(path, response, payload);
  }
  return raw ? payload : payload?.data ?? payload;
}

async function requestFile(path) {
  const response = await fetchApi(path, 'GET');
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw httpRequestError(path, response, payload);
  }
  const disposition = response.headers.get('Content-Disposition') || '';
  const encodedFilename = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plainFilename = disposition.match(/filename="?([^";]+)"?/i)?.[1];
  let filename = plainFilename || 'nexora-company-backup.json';
  if (encodedFilename) {
    try {
      filename = decodeURIComponent(encodedFilename);
    } catch {
      filename = plainFilename || filename;
    }
  }
  return { blob: await response.blob(), filename };
}

export async function companyLogin(credentials) {
  return toFrontendSession(await request('/api/v1/company/auth/login', {
    method: 'POST',
    body: {
      companyCode: credentials.companyCode,
      identifier: credentials.username,
      password: credentials.password
    }
  }));
}

export async function superAdminLogin(identifier, password) {
  return toFrontendSession(await request('/api/v1/super-admin/auth/login', {
    method: 'POST',
    body: { username: identifier, password }
  }));
}

export async function restoreSession(routePreference) {
  if (routePreference === 'COMPANY_USER') {
    return toFrontendSession(await request('/api/v1/company/auth/me'));
  }
  if (routePreference === 'SUPER_ADMIN') {
    return toFrontendSession(await request('/api/v1/super-admin/auth/me'));
  }
  throw new TypeError('An authentication realm must be selected before restoring a session.');
}

export async function logout(roleType) {
  if (roleType === 'SUPER_ADMIN') {
    await request('/api/v1/super-admin/auth/logout', { method: 'POST' });
  } else {
    await request('/api/v1/company/auth/logout', { method: 'POST' });
  }
  sessionStorage.removeItem('nexora_session');
  sessionStorage.removeItem('nexora_session_type');
}

export async function requestPasswordReset(payload) {
  if (payload.accountType === 'SUPER_ADMIN') {
    const identifier = payload.identifier?.trim();
    const body = identifier?.includes('@') ? { email: identifier } : { username: identifier };
    return request('/api/v1/super-admin/auth/forgot-password', { method: 'POST', body });
  }
  return request('/api/v1/auth/forgot-password', { method: 'POST', body: payload });
}

export async function resendPasswordResetOtp(payload) {
  return request('/api/v1/auth/resend-reset-otp', { method: 'POST', body: payload });
}

export async function verifyPasswordResetOtp(payload) {
  return request('/api/v1/auth/verify-reset-otp', { method: 'POST', body: payload });
}

export async function resetPassword(payload) {
  if (payload.accountType === 'SUPER_ADMIN') {
    return request('/api/v1/super-admin/auth/reset-password', {
      method: 'POST',
      body: { token: payload.resetToken, newPassword: payload.newPassword }
    });
  }
  return request('/api/v1/auth/reset-password', { method: 'POST', body: payload });
}

export async function changePassword(payload) {
  return request('/api/v1/auth/change-password', { method: 'POST', body: payload });
}

function platformQuery(path, values = {}) {
  const query = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  const suffix = query.toString();
  return suffix ? `${path}?${suffix}` : path;
}

export async function getPlatformDashboard() {
  return request('/api/v1/super-admin/dashboard');
}

export async function getPlatformSettings() {
  return request('/api/v1/super-admin/platform-settings');
}

export async function updatePlatformSettings(settings) {
  return request('/api/v1/super-admin/platform-settings', {
    method: 'PATCH',
    body: settings
  });
}

export async function getPlatformCompanies(filters = {}) {
  const status = filters.status
    ? String(filters.status).trim().toUpperCase()
      .replaceAll(' ', '_')
      .replaceAll('PENDING_REVIEW', 'PENDING_REVIEW')
    : '';
  const result = await request(platformQuery('/api/v1/super-admin/companies', {
    page: filters.page,
    pageSize: filters.pageSize,
    search: filters.search,
    status: status || undefined,
    subscription_status: filters.subscriptionStatus
  }));
  return {
    ...result,
    items: (result.items || []).map(company => ({
      ...company,
      status: companyStatusLabel(company.status)
    }))
  };
}

export async function getPlatformCompanyDetails(companyId) {
  const result = await request(`/api/v1/super-admin/companies/${encodeURIComponent(companyId)}`);
  const company = result.company || {};
  return {
    ...result,
    company: result.company ? {
      ...company,
      id: company.id,
      name: company.company_name || company.name,
      companyCode: company.company_code || company.companyCode,
      branch: company.metadata?.branch || company.branch || 'Main Branch',
      logoUrl: company.logo_url || company.logoUrl || '',
      legalName: company.legal_name || company.legalName || '',
      email: company.email || '',
      phone: company.phone || '',
      country: company.country || '',
      region: company.region || '',
      city: company.city || '',
      businessType: company.business_type || company.businessType || '',
      registrationNumber: company.registration_number || company.registrationNumber || '',
      tinNumber: company.tin_number || company.tinNumber || '',
      subscriptionPlan: company.subscription_plan || company.subscriptionPlan,
      subscriptionStatus: company.subscription_status || company.subscriptionStatus,
      subscriptionStartDate: company.subscription_start_date || company.subscriptionStartDate,
      subscriptionExpiryDate: company.subscription_expiry_date || company.subscriptionExpiryDate,
      address: company.address || '',
      status: companyStatusLabel(company.status),
      verificationStatus: company.verification_code_status || company.verificationStatus,
      verificationExpiresAt: company.verification_code_expires_at || company.verificationExpiresAt,
      membershipCount: company.membership_count ?? company.membershipCount,
      activeMembershipCount: company.active_membership_count ?? company.activeMembershipCount,
      lastLoginAt: company.last_login_at || company.lastLoginAt,
      lastApiActivityAt: company.last_api_activity_at || company.lastApiActivityAt
    } : result.company
  };
}

export async function createPlatformCompany(company) {
  const result = await request('/api/v1/super-admin/companies', {
    method: 'POST',
    body: {
      companyName: company.name,
      legalName: company.legalName,
      businessType: company.businessType,
      country: company.country,
      region: company.region,
      city: company.city,
      email: company.email,
      phone: company.phone,
      branch: company.branch,
      branchName: company.branch,
      branchAddress: company.branchAddress,
      logoUrl: company.logoUrl,
      address: company.address,
      registrationNumber: company.registrationNumber,
      tinNumber: company.tinNumber,
      subscriptionPlan: company.subscriptionPlan,
      subscriptionStartDate: company.subscriptionStartDate || null,
      subscriptionExpiryDate: company.subscriptionExpiryDate || null,
      subscriptionStatus: company.subscriptionStatus,
      status: company.status,
      systemAdminFullName: company.systemAdminFullName,
      systemAdminUsername: company.systemAdminUsername,
      systemAdminEmail: company.systemAdminEmail,
      initialPassword: company.initialPassword
    }
  });
  return {
    company: result.company ? {
      id: result.company.id,
      name: result.company.company_name,
      companyCode: result.company.company_code
    } : null,
    verificationCode: result.verificationCode
  };
}

export async function updatePlatformCompany(companyId, updates) {
  return request(`/api/v1/super-admin/companies/${encodeURIComponent(companyId)}`, {
    method: 'PATCH',
    body: {
      name: updates.name,
      branch: updates.branch,
      logoUrl: updates.logoUrl,
      email: updates.email,
      phone: updates.phone,
      country: updates.country,
      businessType: updates.businessType,
      tinNumber: updates.tinNumber,
      address: updates.address
    }
  });
}

export async function getPlatformCompanyActivity(companyId) {
  return request(`/api/v1/super-admin/companies/${encodeURIComponent(companyId)}/activity`);
}

export async function getPlatformCompanyAuditLogs(companyId, limit = 50) {
  return request(platformQuery(`/api/v1/super-admin/companies/${encodeURIComponent(companyId)}/audit-logs`, { limit }));
}

export async function getPlatformSubscriptions(filters = {}) {
  return request(platformQuery('/api/v1/super-admin/subscriptions', {
    page: filters.page,
    pageSize: filters.pageSize,
    search: filters.search,
    status: filters.status
  }));
}

export async function updatePlatformCompanySubscription(companyId, updates) {
  const dateToIso = value => value ? new Date(`${value}T00:00:00.000Z`).toISOString() : null;
  return request(`/api/v1/super-admin/companies/${encodeURIComponent(companyId)}/subscription`, {
    method: 'PATCH',
    body: {
      plan: updates.plan,
      status: String(updates.status || '').toUpperCase(),
      startDate: dateToIso(updates.startDate),
      expiryDate: dateToIso(updates.expiryDate)
    }
  });
}

export async function updatePlatformCompanyStatus(companyId, status) {
  return request(`/api/v1/super-admin/companies/${encodeURIComponent(companyId)}/status`, {
    method: 'PATCH',
    body: typeof status === 'object'
      ? { ...status, status: companyStatusDatabaseValue(status.status) }
      : { status: companyStatusDatabaseValue(status) }
  });
}

function companyStatusLabel(status) {
  const normalized = String(status || '').trim().toUpperCase();
  if (normalized === 'PENDING_REVIEW') return 'Pending review';
  if (normalized === 'ACTIVE') return 'Active';
  if (normalized === 'INACTIVE') return 'Inactive';
  if (normalized === 'SUSPENDED') return 'Suspended';
  return status || '';
}

function companyStatusDatabaseValue(status) {
  return String(status || '').trim().toUpperCase().replaceAll(' ', '_');
}

export async function getPlatformVerificationCodes(filters = {}) {
  const result = await request(platformQuery('/api/v1/super-admin/verification-codes', {
    page: filters.page,
    pageSize: filters.pageSize,
    search: filters.search,
    status: filters.status
  }));
  return {
    ...result,
    items: (result.items || []).map(item => ({
      ...item,
      status: companyStatusLabel(item.status)
    }))
  };
}

export async function getPlatformCompanyAdmins(filters = {}) {
  const result = await request(platformQuery('/api/v1/super-admin/company-users', {
    page: filters.page,
    pageSize: filters.pageSize,
    search: filters.search,
    status: filters.status === 'Active' ? 'ACTIVE'
      : filters.status === 'Locked' ? 'LOCKED'
        : filters.status === 'Inactive' ? 'INACTIVE' : undefined
  }));
  return {
    ...result,
    items: (result.items || []).map(admin => ({
      id: admin.id,
      fullName: admin.full_name,
      username: admin.username,
      email: admin.email,
      status: admin.membership_status === 'ACTIVE' ? 'Active'
        : admin.membership_status === 'SUSPENDED' ? 'Suspended' : 'Inactive',
      companyName: admin.company_name,
      companyCode: admin.company_code,
      lastLoginAt: admin.last_login_at
    }))
  };
}

export async function updatePlatformCompanyAdminStatus(userId, status) {
  return request(`/api/v1/super-admin/company-users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: {
      status: status === 'Active' ? 'ACTIVE' : status === 'Locked' ? 'LOCKED' : 'INACTIVE',
      isActive: status === 'Active'
    }
  });
}

export async function resetPlatformCompanyAdminPassword(userId, currentPassword) {
  return request(`/api/v1/super-admin/company-users/${encodeURIComponent(userId)}/password-reset`, {
    method: 'POST',
    body: { currentPassword }
  });
}

export async function getPlatformCompanyAdminPasswordHistory(userId) {
  return request(`/api/v1/super-admin/company-users/${encodeURIComponent(userId)}/password-reset-history`);
}

export async function revokePlatformCompanyAdminSessions(userId, currentPassword) {
  return request(`/api/v1/super-admin/company-users/${encodeURIComponent(userId)}/revoke-sessions`, {
    method: 'POST',
    body: { currentPassword }
  });
}

export async function getManagedUsers(filters = {}) {
  const query = new URLSearchParams();
  if (filters.search) query.set('search', String(filters.search));
  if (filters.status) query.set('status', String(filters.status));
  if (filters.page) query.set('page', String(filters.page));
  if (filters.pageSize) query.set('pageSize', String(filters.pageSize));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  const result = await request(`/api/v1/company/users${suffix}`);
  const items = (result.items || [])
    .map(user => {
      const membershipStatus = user.membership_status || user.status || '';
      const accountActive = user.account_status === 'ACTIVE';
      const membershipActive = membershipStatus === 'ACTIVE';
      const roles = user.assigned_roles || [];
      return {
        ...user,
        id: user.id,
        membershipId: user.membership_id,
        fullName: user.full_name,
        username: user.username,
        email: user.email,
        phone: user.phone || '',
        employeeCode: user.employee_code,
        jobTitle: user.job_title || '',
        departmentId: user.department_id || '',
        department: user.department_name || '',
        branchId: user.branch_id || '',
        branch: user.branch_name || '',
        roleIds: roles.map(role => role.id),
        roleNames: roles.map(role => role.name),
        membershipStatus,
        status: !membershipActive
          ? membershipStatus === 'SUSPENDED' ? 'Suspended' : 'Inactive'
          : accountActive ? 'Active' : 'Inactive (account disabled)',
        isActive: membershipActive && accountActive,
        lastLoginAt: user.last_login_at
      };
    });
  return { items, pagination: result.pagination };
}

export async function getManagedUserOptions() {
  return request('/api/v1/company/users/options');
}

export async function getCompanyBranches() {
  return request('/api/v1/company/branches');
}

export async function createCompanyBranch(branch) {
  return request('/api/v1/company/branches', { method: 'POST', body: branch });
}

export async function updateCompanyBranch(branchId, updates) {
  return request(`/api/v1/company/branches/${encodeURIComponent(branchId)}`, {
    method: 'PATCH',
    body: updates
  });
}

export async function getCompanyDepartments() {
  return request('/api/v1/company/departments');
}

export async function createCompanyDepartment(department) {
  return request('/api/v1/company/departments', { method: 'POST', body: department });
}

export async function updateCompanyDepartment(departmentId, updates) {
  return request(`/api/v1/company/departments/${encodeURIComponent(departmentId)}`, {
    method: 'PATCH',
    body: updates
  });
}

export async function createManagedUser(user) {
  return request('/api/v1/company/users', {
    method: 'POST',
    body: user
  });
}

export async function updateManagedUser(userId, updates) {
  return request(`/api/v1/company/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: updates
  });
}

export async function requestManagedUserPasswordReset(userId) {
  return request(`/api/v1/company/users/${encodeURIComponent(userId)}/password-reset`, {
    method: 'POST',
    body: {}
  });
}

export async function getManagedUserPasswordHistory(userId) {
  return request(`/api/v1/company/users/${encodeURIComponent(userId)}/password-reset-history`);
}

export async function revokeManagedUserSessions(userId) {
  return request(`/api/v1/company/users/${encodeURIComponent(userId)}/revoke-sessions`, {
    method: 'POST',
    body: {}
  });
}

export async function getPlatformAccount() {
  const result = await request('/api/v1/super-admin/auth/me');
  return {
    account: {
      id: result.user.id,
      fullName: result.user.fullName,
      username: result.user.username,
      email: result.user.email
    }
  };
}

export async function updatePlatformAccount(profile) {
  const result = await request('/api/v1/super-admin/account', {
    method: 'PATCH',
    body: { fullName: profile.fullName, email: profile.email }
  });
  return {
    account: {
      id: result.account.id,
      fullName: result.account.full_name,
      username: result.account.username,
      email: result.account.email
    }
  };
}

export async function changePlatformPassword(passwordChange) {
  return request('/api/v1/super-admin/auth/change-password', {
    method: 'POST',
    body: {
      currentPassword: passwordChange.currentPassword,
      newPassword: passwordChange.newPassword
    }
  });
}

export async function getPlatformRolesAndPermissions() {
  const [roles, permissions] = await Promise.all([
    request('/api/v1/super-admin/roles'),
    request('/api/v1/super-admin/permissions')
  ]);
  return { roles: roles.items || [], permissions: permissions.items || [] };
}

export async function getCompanySetting(key) {
  if (key === 'general') return request('/api/v1/settings/general');
  if (key === 'security') return request('/api/v1/settings/security');
  if (key === 'preferences') return request('/api/v1/settings/preferences');
  return request(`/api/v1/company/settings/${encodeURIComponent(key)}`);
}

export async function getCompanyRoles() {
  return request('/api/v1/company/roles');
}

export async function getCompanyPermissions() {
  return request('/api/v1/company/permissions');
}

export async function createCompanyRole(role) {
  return request('/api/v1/company/roles', {
    method: 'POST',
    body: role
  });
}

export async function seedCompanyStarterRoles() {
  return request('/api/v1/company/roles/seed-starters', { method: 'POST', body: {} });
}

export async function updateCompanyRole(roleId, role) {
  return request(`/api/v1/company/roles/${encodeURIComponent(roleId)}`, {
    method: 'PATCH',
    body: role
  });
}

export async function updateCompanyRolePermissions(roleId, permissionIds) {
  return request(`/api/v1/company/roles/${encodeURIComponent(roleId)}/permissions`, {
    method: 'PUT',
    body: { permissionIds }
  });
}

export async function getCompanyDashboard() {
  return request('/api/v1/company/dashboard');
}

export async function getCompanyFinancialPosition(asOfDate) {
  const query = asOfDate ? `?asOfDate=${encodeURIComponent(asOfDate)}` : '';
  return request(`/api/v1/company/financial-position${query}`);
}

export async function initializeCompanyChartOfAccounts() {
  return request('/api/v1/company/financial-position/accounts/initialize', {
    method: 'POST',
    body: {}
  });
}

export async function createCompanyJournalEntry(entry) {
  return request('/api/v1/company/financial-position/journal-entries', {
    method: 'POST',
    body: entry
  });
}

export async function getCompanySystemInformation() {
  return request('/api/v1/company/system-information');
}

export async function getCompanyStores(status) {
  const suffix = status ? `?status=${encodeURIComponent(status)}` : '';
  return request(`/api/v1/company/stores${suffix}`);
}
export async function getCompanyStockBalances(filters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  });
  const suffix = params.toString() ? `?${params}` : '';
  return request(`/api/v1/company/stock-balances${suffix}`, { raw: true });
}

export async function createCompanyStore(store) {
  return request('/api/v1/company/stores', {
    method: 'POST',
    body: store
  });
}

export async function updateCompanyStore(id, store) {
  return request(`/api/v1/company/stores/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: store
  });
}

export async function getCompanyModuleSettings() {
  return request('/api/v1/company/settings/modules');
}

export async function updateCompanyModuleSetting(moduleKey, values) {
  return request(`/api/v1/company/settings/modules/${encodeURIComponent(moduleKey)}`, {
    method: 'PATCH',
    body: values
  });
}

export async function getSystemHealth() {
  return request('/api/v1/system/health');
}

export async function getCompanyEmployees(filters = {}) {
  const query = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  const suffix = query.toString() ? `?${query}` : '';
  return request(`/api/v1/company/employees${suffix}`);
}

export async function createCompanyEmployee(payload) {
  return request('/api/v1/company/employees', { method: 'POST', body: payload, raw: true });
}

export async function createEmployeeLoginAccount(employeeId, payload) {
  return request(`/api/v1/company/employees/${encodeURIComponent(employeeId)}/account`, {
    method: 'POST',
    body: payload
  });
}

export async function getOperationalRecords(moduleKey) {
  return request(`/api/v1/company/operations/${encodeURIComponent(moduleKey)}`);
}

export async function createOperationalRecord(moduleKey, record) {
  return request(`/api/v1/company/operations/${encodeURIComponent(moduleKey)}`, {
    method: 'POST',
    body: record
  });
}

export async function updateOperationalRecord(moduleKey, id, record) {
  return request(`/api/v1/company/operations/${encodeURIComponent(moduleKey)}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: record
  });
}

export async function deleteOperationalRecord(moduleKey, id) {
  return request(`/api/v1/company/operations/${encodeURIComponent(moduleKey)}/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

const erpMasterPaths = { item: 'items', product: 'products', service: 'services' };

function erpMasterPath(moduleKey) {
  const path = erpMasterPaths[moduleKey];
  if (!path) throw new Error('Unsupported ERP master module.');
  return path;
}

export async function getCompanyErpMasters(moduleKey, filters = {}) {
  const query = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  const queryString = query.toString();
  const suffix = queryString ? `?${queryString}` : '';
  return request(`/api/v1/company/${erpMasterPath(moduleKey)}${suffix}`);
}

export async function getAllCompanyErpMasters(moduleKey, filters = {}) {
  const items = [];
  let page = 1;
  let totalPages = 1;
  do {
    const result = await getCompanyErpMasters(moduleKey, { ...filters, page, pageSize: 100 });
    items.push(...(result.items || []));
    totalPages = Number(result.pagination?.totalPages || 0);
    page += 1;
  } while (page <= totalPages);
  return items;
}

export async function createCompanyErpMaster(moduleKey, record) {
  return request(`/api/v1/company/${erpMasterPath(moduleKey)}`, {
    method: 'POST',
    body: record
  });
}

export async function updateCompanyErpMaster(moduleKey, id, record) {
  return request(`/api/v1/company/${erpMasterPath(moduleKey)}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: record
  });
}

export async function setCompanyErpMasterStatus(moduleKey, id, status) {
  return request(`/api/v1/company/${erpMasterPath(moduleKey)}/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: { status }
  });
}

export async function deactivateCompanyErpMaster(moduleKey, id) {
  return request(`/api/v1/company/${erpMasterPath(moduleKey)}/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

function serializeCompanyParty(row) {
  const rawData = row?.data && typeof row.data === 'object' && !Array.isArray(row.data)
    ? row.data
    : {};
  const data = { ...rawData };
  ['password','passwordHash','password_hash','accountPassword','initialPassword','confirmPassword'].forEach(key => delete data[key]);
  const rawStatus = String(row?.status || data.status || 'ACTIVE').trim().toUpperCase();
  const status = ['INACTIVE','IN','I'].includes(rawStatus) ? 'INACTIVE' : 'ACTIVE';
  data.status = status;
  return {
    ...data,
    id: row?.id,
    code: row?.code || '',
    name: row?.name || data.fullName || '',
    partyType: row?.party_type,
    status,
    state: status === 'INACTIVE' ? 'Inactive' : 'Active',
    loginAccountLinked: row?.login_account_linked === true,
    createdAt: row?.created_at,
    updatedAt: row?.updated_at
  };
}

function companyPartyQuery(filters = {}) {
  const query = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  const suffix = query.toString();
  return `/api/v1/company/parties${suffix ? `?${suffix}` : ''}`;
}

export async function getCompanyParties(filters = {}) {
  const result = await request(companyPartyQuery(filters), { raw: true });
  return {
    items: (Array.isArray(result?.data) ? result.data : []).map(serializeCompanyParty),
    pagination: result?.pagination || { page: 1, pageSize: 25, total: 0, totalPages: 0 }
  };
}

export async function getAllCompanyParties(filters = {}) {
  const items = [];
  let page = 1;
  let totalPages = 1;
  do {
    const result = await getCompanyParties({ ...filters, page, pageSize: 100 });
    items.push(...result.items);
    totalPages = Number(result.pagination.totalPages || 0);
    page += 1;
  } while (page <= totalPages);
  return items;
}

function companyPartyPayload(record) {
  const rawStatus = String(record.state || record.status || 'ACTIVE').trim().toUpperCase();
  const status = ['INACTIVE','IN','I'].includes(rawStatus) ? 'INACTIVE' : 'ACTIVE';
  const {
    id, companyId, partyType, state, status: _status, loginAccountLinked, reference, date,
    accountUsername, accountStatus, accountRoleIds, username, role,
    password, accountPassword, initialPassword, confirmPassword,
    ...data
  } = record;
  ['password','passwordHash','password_hash','accountPassword','initialPassword','confirmPassword'].forEach(key => delete data[key]);
  data.status = status;
  return {
    partyType: ['EMPLOYEE', 'CUSTOMER', 'SUPPLIER'].includes(String(partyType || '').toUpperCase())
      ? String(partyType).toUpperCase()
      : 'EMPLOYEE',
    code: record.code,
    name: record.name || record.fullName,
    data,
    status: status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE'
  };
}

export async function createCompanyParty(record) {
  const result = await request('/api/v1/company/parties', {
    method: 'POST',
    body: companyPartyPayload(record),
    raw: true
  });
  return serializeCompanyParty(result?.data);
}

export async function updateCompanyParty(id, record) {
  const result = await request(`/api/v1/company/parties/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: companyPartyPayload(record),
    raw: true
  });
  return serializeCompanyParty(result?.data);
}

export async function setCompanyPartyStatus(id, status) {
  const rawStatus = String(status || 'ACTIVE').trim().toUpperCase();
  const normalizedStatus = ['INACTIVE','IN','I'].includes(rawStatus) ? 'INACTIVE' : 'ACTIVE';
  const result = await request(`/api/v1/company/parties/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { status: normalizedStatus, data: { status: normalizedStatus } },
    raw: true
  });
  return {
    ...serializeCompanyParty(result?.data),
    loginAccountLinked: result?.loginAccountLinked === true
  };
}

function erpCollection(result) {
  return {
    items: result?.data || result?.items || [],
    pagination: result?.pagination || null
  };
}

async function erpGet(path, filters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  });
  const suffix = params.toString() ? `?${params}` : '';
  return erpCollection(await request(`${path}${suffix}`, { raw: true }));
}

export function getCompanySales(filters = {}) {
  return erpGet('/api/v1/company/sales', filters);
}
export function getCompanySale(id) {
  return request(`/api/v1/company/sales/${encodeURIComponent(id)}`, { raw: true });
}
export function createCompanySale(payload) {
  return request('/api/v1/company/sales', { method: 'POST', body: payload, raw: true });
}
export function confirmCompanySale(id, storeId) {
  return request(`/api/v1/company/sales/${encodeURIComponent(id)}/confirm`, {
    method: 'POST',
    body: storeId ? { storeId } : {},
    raw: true
  });
}
export function cancelCompanySale(id, storeId) {
  return request(`/api/v1/company/sales/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    body: storeId ? { storeId } : {},
    raw: true
  });
}
export function returnCompanySale(id, payload) {
  return request(`/api/v1/company/sales/${encodeURIComponent(id)}/return`, {
    method: 'POST',
    body: payload,
    raw: true
  });
}

export function getCompanyPurchaseOrders(filters = {}) {
  return erpGet('/api/v1/company/purchase-orders', filters);
}
export function getCompanyPurchaseOrder(id) {
  return request(`/api/v1/company/purchase-orders/${encodeURIComponent(id)}`, { raw: true });
}
export function createCompanyPurchaseOrder(payload) {
  return request('/api/v1/company/purchase-orders', { method: 'POST', body: payload, raw: true });
}
export function approveCompanyPurchaseOrder(id) {
  return request(`/api/v1/company/purchase-orders/${encodeURIComponent(id)}/approve`, { method: 'POST', body: {}, raw: true });
}
export function getCompanyGoodsReceipts() {
  return erpGet('/api/v1/company/goods-receipts');
}
export function createCompanyGoodsReceipt(payload) {
  return request('/api/v1/company/goods-receipts', { method: 'POST', body: payload, raw: true });
}
export function confirmCompanyGoodsReceipt(id) {
  return request(`/api/v1/company/goods-receipts/${encodeURIComponent(id)}/confirm`, { method: 'POST', body: {}, raw: true });
}

export function getCompanyStoreRequests(filters = {}) {
  return erpGet('/api/v1/company/store-requests', filters);
}
export function getCompanyStoreRequest(id) {
  return request(`/api/v1/company/store-requests/${encodeURIComponent(id)}`, { raw: true });
}
export function createCompanyStoreRequest(payload) {
  return request('/api/v1/company/store-requests', { method: 'POST', body: payload, raw: true });
}
export function approveCompanyStoreRequest(id, lines = []) {
  return request(`/api/v1/company/store-requests/${encodeURIComponent(id)}/approve`, { method: 'POST', body: { lines }, raw: true });
}
export function rejectCompanyStoreRequest(id) {
  return request(`/api/v1/company/store-requests/${encodeURIComponent(id)}/reject`, { method: 'POST', body: {}, raw: true });
}

export function getCompanyStockIssues() {
  return erpGet('/api/v1/company/stock-issues');
}
export function createCompanyStockIssue(payload) {
  return request('/api/v1/company/stock-issues', { method: 'POST', body: payload, raw: true });
}
export function confirmCompanyStockIssue(id) {
  return request(`/api/v1/company/stock-issues/${encodeURIComponent(id)}/confirm`, { method: 'POST', body: {}, raw: true });
}
export function cancelCompanyStockIssue(id) {
  return request(`/api/v1/company/stock-issues/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: {}, raw: true });
}

export function getCompanyStockTransfers() {
  return erpGet('/api/v1/company/stock-transfers');
}
export function createCompanyStockTransfer(payload) {
  return request('/api/v1/company/stock-transfers', { method: 'POST', body: payload, raw: true });
}
export function dispatchCompanyStockTransfer(id) {
  return request(`/api/v1/company/stock-transfers/${encodeURIComponent(id)}/dispatch`, { method: 'POST', body: {}, raw: true });
}
export function receiveCompanyStockTransfer(id) {
  return request(`/api/v1/company/stock-transfers/${encodeURIComponent(id)}/receive`, { method: 'POST', body: {}, raw: true });
}

export function getCompanyStockReturns() {
  return erpGet('/api/v1/company/stock-returns');
}
export function createCompanyStockReturn(payload) {
  return request('/api/v1/company/stock-returns', { method: 'POST', body: payload, raw: true });
}
export function confirmCompanyStockReturn(id) {
  return request(`/api/v1/company/stock-returns/${encodeURIComponent(id)}/confirm`, { method: 'POST', body: {}, raw: true });
}

export function getCompanyStockAdjustments() {
  return erpGet('/api/v1/company/stock-adjustments');
}
export function createCompanyStockAdjustment(payload) {
  return request('/api/v1/company/stock-adjustments', { method: 'POST', body: payload, raw: true });
}
export function approveCompanyStockAdjustment(id) {
  return request(`/api/v1/company/stock-adjustments/${encodeURIComponent(id)}/approve`, { method: 'POST', body: {}, raw: true });
}

export function getCompanyStockCounts() {
  return erpGet('/api/v1/company/stock-counts');
}
export function createCompanyStockCount(payload) {
  return request('/api/v1/company/stock-counts', { method: 'POST', body: payload, raw: true });
}
export function approveCompanyStockCount(id) {
  return request(`/api/v1/company/stock-counts/${encodeURIComponent(id)}/approve`, { method: 'POST', body: {}, raw: true });
}

export function getCompanyItemConsumptions() {
  return erpGet('/api/v1/company/item-consumptions');
}
export function createCompanyItemConsumption(payload) {
  return request('/api/v1/company/item-consumptions', { method: 'POST', body: payload, raw: true });
}
export function confirmCompanyItemConsumption(id) {
  return request(`/api/v1/company/item-consumptions/${encodeURIComponent(id)}/confirm`, { method: 'POST', body: {}, raw: true });
}

export async function getCompanyBackups() {
  return request('/api/v1/company/backups');
}

export async function createCompanyBackup() {
  return request('/api/v1/company/backups', {
    method: 'POST',
    body: {}
  });
}

export async function downloadCompanyBackup(backupId) {
  return requestFile(`/api/v1/company/backups/${encodeURIComponent(backupId)}/download`);
}

export async function restoreCompanyBackup(backup) {
  return request('/api/v1/company/backups/restore', {
    method: 'POST',
    body: backup
  });
}

export async function restoreSavedCompanyBackup(backupId) {
  return request(`/api/v1/company/backups/${encodeURIComponent(backupId)}/restore`, {
    method: 'POST',
    body: {}
  });
}

export async function updateCompanySetting(key, values) {
  if (key === 'general') return request('/api/v1/settings/general', {
    method: 'PATCH',
    body: values
  });
  if (key === 'security') return request('/api/v1/settings/security', {
    method: 'PATCH',
    body: values
  });
  if (key === 'preferences') return request('/api/v1/settings/preferences', {
    method: 'PATCH',
    body: values
  });
  return request(`/api/v1/company/settings/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: values
  });
}

export async function uploadCompanyLogo(dataUrl) {
  return request('/api/v1/settings/general/logo', {
    method: 'POST',
    body: { dataUrl }
  });
}

export async function updatePlatformRolePermissions(roleId, permissionCodes) {
  return request(`/api/v1/super-admin/roles/${encodeURIComponent(roleId)}/permissions`, {
    method: 'PUT',
    body: { permissionCodes }
  });
}

function toFrontendSession(data) {
  if (!data?.user) throw new Error('The authentication service returned an invalid session.');
  const flatPermissions = data.flatPermissions || [];
  const nestedPermissions = {};
  const settingsModules = {
    general: 'settings-general-settings',
    'general-settings': 'settings-general-settings',
    preferences: 'settings-company-preferences',
    'company-preferences': 'settings-company-preferences',
    notifications: 'settings-notification-settings',
    'notification-settings': 'settings-notification-settings',
    security: 'settings-security-user-management',
    'security-user-management': 'settings-security-user-management',
    roles: 'settings-roles-permissions',
    'roles-permissions': 'settings-roles-permissions',
    departments: 'settings-department-management',
    'department-management': 'settings-department-management',
    audit: 'settings-audit-logs',
    'audit-logs': 'settings-audit-logs',
    backups: 'settings-backup-restore',
    'backup-restore': 'settings-backup-restore',
    subscription: 'settings-system-licence-subscription',
    'system-licence-subscription': 'settings-system-licence-subscription',
    system: 'settings-system-information',
    'system-information': 'settings-system-information',
    users: 'settings-security-user-management'
  };
  flatPermissions.forEach(permission => {
    const parts = String(permission).split('.');
    const isSettingsPermission = parts[0] === 'settings' && parts.length === 3;
    const moduleKey = isSettingsPermission ? parts[1] : parts[0];
    const actionKey = parts[parts.length - 1];
    const moduleId = settingsModules[moduleKey] || moduleKey;
    nestedPermissions[moduleId] ||= {};
    if (['read', 'view'].includes(actionKey)) nestedPermissions[moduleId].view = true;
    if (actionKey === 'create') nestedPermissions[moduleId].create = true;
    if (['edit', 'update', 'manage', 'restore'].includes(actionKey)) {
      nestedPermissions[moduleId].edit = true;
    }
    if (['update', 'manage', 'restore'].includes(actionKey)) {
      nestedPermissions[moduleId].manage = true;
    }
    if (actionKey === 'delete') nestedPermissions[moduleId].delete = true;
    if (['approve', 'reject', 'print', 'export', 'restore', 'manage', 'configure'].includes(actionKey)) {
      nestedPermissions[moduleId][actionKey] = true;
    }
  });
  if (data.user.accountType === 'COMPANY_USER') {
    ['dashboard', 'calendar', 'activity-log', 'security'].forEach(moduleId => {
      nestedPermissions[moduleId] = { view: true };
    });
  }
  const session = {
    ...data.user,
    employeeName: data.user.fullName,
    roleType: data.user.accountType,
    companyId: data.business?.companyCode || null,
    companyName: data.business?.name || null,
    permissions: Object.keys(nestedPermissions).length ? nestedPermissions : (data.permissions || {}),
    flatPermissions,
    business: data.business || null
  };
  sessionStorage.setItem('nexora_session', JSON.stringify(session));
  sessionStorage.setItem('nexora_session_type', session.roleType === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'COMPANY_USER');
  window.dispatchEvent(new CustomEvent(AUTH_SESSION_UPDATED_EVENT, { detail: session }));
  return session;
}

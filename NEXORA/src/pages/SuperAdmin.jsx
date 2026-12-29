import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Building2, Copy, Eye, EyeOff, KeyRound, Search, ShieldCheck, Users
} from 'lucide-react';
import {
  changePlatformPassword, createPlatformCompany, getPlatformAccount, getPlatformCompanyAdmins,
  getPlatformCompanies, getPlatformCompanyActivity, getPlatformCompanyAuditLogs,
  getPlatformCompanyDetails, getPlatformDashboard, getPlatformSubscriptions, getPlatformVerificationCodes,
  getPlatformCompanyAdminPasswordHistory, resetPlatformCompanyAdminPassword,
  revokePlatformCompanyAdminSessions, superAdminLogin, updatePlatformAccount,
  updatePlatformCompany, updatePlatformCompanyAdminStatus, updatePlatformCompanyStatus,
  updatePlatformCompanySubscription,
  getPlatformRolesAndPermissions, updatePlatformRolePermissions,
  getPlatformSettings, updatePlatformSettings
} from '../services/authApi';

const dashboardSections = [
  { id: 'overview', label: 'Dashboard Overview' },
  { id: 'companies', label: 'Company Management' },
  { id: 'subscriptions', label: 'Subscription Management' },
  { id: 'register', label: 'Register New Company' },
  { id: 'codes', label: 'Verification Codes' },
  { id: 'admins', label: 'System Administrators' },
  { id: 'permissions', label: 'Roles & Permissions' },
  { id: 'platform-settings', label: 'Platform Settings' },
  { id: 'account', label: 'Account Settings' }
];

const companyBusinessTypes = [
  'Retail Business','Wholesale Business','Manufacturing','Electronics and Technology',
  'Supermarket and Grocery','Hotel and Hospitality','Restaurant and Cafe',
  'Pharmacy and Healthcare','Construction and Building Materials','Agriculture and Farming',
  'Transport and Logistics','Education and Training','Professional Services',
  'Import and Export','Other'
];

function SearchableBusinessType({ value, onChange }) {
  return <label>Business type
    <div className="searchable-business-type">
      <input
        required
        list="nexora-company-business-types"
        value={value}
        onChange={event => onChange(event.target.value)}
        placeholder="Search or select a business type"
      />
      {value && <button type="button" aria-label="Clear business type" onClick={() => onChange('')}>Clear</button>}
    </div>
    <datalist id="nexora-company-business-types">
      {companyBusinessTypes.map(option => <option key={option} value={option} />)}
    </datalist>
  </label>;
}

const emptyCompanyForm = {
  name: '', branch: 'Head Office', logoUrl: '', email: '', phone: '', address: '',
  country: 'Ethiopia', region: '', city: '', legalName: '', branchAddress: '',
  businessType: '', registrationNumber: '', tinNumber: '', subscriptionPlan: 'Standard',
  subscriptionStartDate: '', subscriptionExpiryDate: '', subscriptionStatus: 'Active',
  status: 'Active', systemAdminFullName: '', systemAdminUsername: '',
  systemAdminEmail: '', initialPassword: ''
};

const emptyPasswordForm = {
  currentPassword: '', newPassword: '', confirmPassword: '', revokeOtherSessions: true
};

const emptyPlatformSettings = {
  platformName: 'NEXORA Platform',
  supportEmail: '',
  supportPhone: '',
  website: ''
};

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString();
}

function dateInputValue(value) {
  return value ? new Date(value).toISOString().slice(0, 10) : '';
}

function StatusBadge({ children }) {
  return <span className={`super-admin-status status-${String(children).toLowerCase()}`}>{children}</span>;
}

function ErrorMessage({ children }) {
  return children ? <div className="error-banner" role="alert">{children}</div> : null;
}

function EmptyTable({ columns, message }) {
  return <tr><td colSpan={columns} className="super-admin-empty-row">{message}</td></tr>;
}

function LogoField({ value, onChange }) {
  const [error, setError] = useState('');
  const upload = event => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Choose a PNG, JPEG, or WebP image.');
      event.target.value = '';
      return;
    }
    if (file.size > 512 * 1024) {
      setError('Logo images must be 512 KB or smaller.');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange(reader.result);
        setError('');
        event.target.value = '';
      } else {
        setError('The selected logo could not be read.');
      }
    };
    reader.onerror = () => setError('The selected logo could not be read.');
    reader.readAsDataURL(file);
  };
  return <>
    <label>Logo URL or data URL<input value={value} onChange={event => onChange(event.target.value)} /></label>
    <label>Upload logo (PNG/JPEG/WebP, up to 512 KB)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} /></label>
    <ErrorMessage>{error}</ErrorMessage>
  </>;
}

function Pager({ page, totalPages, onPageChange }) {
  if (totalPages < 2) return null;
  return <div className="super-admin-pager">
    <span>Page {page} of {totalPages}</span>
    <div>
      <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Previous</button>
      <button type="button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>Next</button>
    </div>
  </div>;
}

function CompanyDetailsDialog({ company, activity, audit, auditError, onClose }) {
  const details = [
    ['Company', company.name],
    ['Company identifier', company.companyCode],
    ['Legal name', company.legalName],
    ['Registration number', company.registrationNumber],
    ['Business type', company.businessType],
    ['TIN number', company.tinNumber],
    ['Country', company.country],
    ['Email', company.email],
    ['Phone', company.phone],
    ['Registered', formatDate(company.createdAt)],
    ['Company status', company.status],
    ['Verification status', company.verificationStatus],
    ['Subscription plan', company.subscriptionPlan],
    ['Subscription status', company.subscriptionStatus],
    ['Subscription starts', formatDate(company.subscriptionStartDate)],
    ['Subscription expires', formatDate(company.subscriptionExpiryDate)],
    ['Suspension reason', company.suspensionReason || '—'],
    ['Suspended at', formatDate(company.suspendedAt)],
    ['Suspended by', company.suspendedBy || '—']
  ];
  return <div className="super-admin-modal-backdrop" role="presentation" onMouseDown={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section className="super-admin-modal" role="dialog" aria-modal="true" aria-labelledby="company-details-title">
      <div className="modal-head">
        <h2 id="company-details-title">Company details</h2>
        <p>{company.companyCode} · {company.name}</p>
      </div>
      <dl className="company-details-grid">{details.map(([label, value]) => <React.Fragment key={label}>
        <dt>{label}</dt><dd>{value || '—'}</dd>
      </React.Fragment>)}</dl>
      <h3>Recorded activity</h3>
      <dl className="company-details-grid">
        <dt>Total memberships</dt><dd>{activity?.membershipCount ?? company.membershipCount ?? 0}</dd>
        <dt>Active memberships</dt><dd>{activity?.activeMembershipCount ?? company.activeMembershipCount ?? 0}</dd>
        <dt>Last login</dt><dd>{formatDate(activity?.lastLoginAt || company.lastLoginAt)}</dd>
        <dt>Last recorded API activity</dt><dd>{formatDate(activity?.lastApiActivityAt || company.lastApiActivityAt)}</dd>
        <dt>Last company audit event</dt><dd>{formatDate(activity?.lastCompanyAuditAt)}</dd>
      </dl>
      <h3>Recent audit history</h3>
      {auditError && <ErrorMessage>{auditError}</ErrorMessage>}
      {audit.length ? <div className="super-admin-table-wrap"><table className="super-admin-table">
        <thead><tr><th>Action</th><th>Actor</th><th>Details</th><th>Source</th><th>Date</th></tr></thead>
        <tbody>{audit.map(item => <tr key={item.id}>
          <td>{item.action}</td><td>{item.actor}</td><td>{item.description}</td>
          <td>{item.source}</td><td>{formatDate(item.createdAt)}</td>
        </tr>)}</tbody>
      </table></div> : <p>No recorded audit events are available.</p>}
      <div className="form-actions modal-actions"><button type="button" onClick={onClose}>Close</button></div>
    </section>
  </div>;
}

function CompanyStatusDialog({ change, onChange, onClose, onSubmit, pending }) {
  const currentStatus = String(change.company.status || '').toUpperCase().replaceAll(' ', '_');
  const statuses = [
    ['ACTIVE', 'Active'],
    ['SUSPENDED', 'Suspended'],
    ['INACTIVE', 'Inactive'],
    ['PENDING_REVIEW', 'Pending review']
  ].filter(([value]) => value !== currentStatus);
  return <div className="super-admin-modal-backdrop" role="presentation" onMouseDown={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <form className="super-admin-modal super-admin-form" onSubmit={onSubmit}
      role="dialog" aria-modal="true" aria-labelledby="company-status-title">
      <div className="modal-head">
        <h2 id="company-status-title">Change company access</h2>
        <p>{change.company.name} · current status: {change.company.status}</p>
      </div>
      <div className="form-grid">
        <label>New status<select required value={change.status}
          onChange={event => onChange(current => ({ ...current, status: event.target.value }))}>
          {statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {change.status === 'SUSPENDED' && <label className="super-admin-wide-field">Suspension reason
          <textarea required minLength="3" maxLength="2000" value={change.reason}
            onChange={event => onChange(current => ({ ...current, reason: event.target.value }))} />
        </label>}
      </div>
      <p>Non-active company statuses block company sign-in and protected API access. Existing company data is preserved; active sessions are revoked when access is blocked.</p>
      {change.status === 'INACTIVE' && <p>Deactivate {change.company.name}? Company users will lose access, but company records and transaction history will be preserved.</p>}
      <ErrorMessage>{change.error}</ErrorMessage>
      <div className="form-actions modal-actions">
        <button type="button" onClick={onClose} disabled={pending}>Cancel</button>
        <button className="primary" type="submit" disabled={pending}>
          {pending ? 'Updating...' : 'Confirm status change'}
        </button>
      </div>
    </form>
  </div>;
}

function SubscriptionEditor({ company, form, onChange, onClose, onSubmit, pending }) {
  return <div className="super-admin-modal-backdrop" role="presentation" onMouseDown={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <form className="super-admin-modal super-admin-form" onSubmit={onSubmit}
      role="dialog" aria-modal="true" aria-labelledby="subscription-edit-title">
      <div className="modal-head">
        <h2 id="subscription-edit-title">Manage subscription</h2>
        <p>{company.name} · {company.companyCode}</p>
      </div>
      <div className="form-grid">
        <label>Plan<input required maxLength="100" value={form.plan}
          onChange={event => onChange(current => ({ ...current, plan: event.target.value }))} /></label>
        <label>Subscription status<select value={form.status}
          onChange={event => onChange(current => ({ ...current, status: event.target.value }))}>
          <option value="TRIAL">Trial</option><option value="ACTIVE">Active</option>
          <option value="EXPIRED">Expired</option><option value="CANCELLED">Cancelled</option>
          <option value="SUSPENDED">Suspended</option>
        </select></label>
        <label>Starts<input type="date" value={form.startDate}
          onChange={event => onChange(current => ({ ...current, startDate: event.target.value }))} /></label>
        <label>Expires<input type="date" value={form.expiryDate}
          onChange={event => onChange(current => ({ ...current, expiryDate: event.target.value }))} /></label>
      </div>
      <p>Subscription changes do not override a manual company suspension. A subscription that does not permit access will block login and protected API requests.</p>
      <ErrorMessage>{form.error}</ErrorMessage>
      <div className="form-actions modal-actions">
        <button type="button" onClick={onClose} disabled={pending}>Cancel</button>
        <button className="primary" type="submit" disabled={pending}>{pending ? 'Saving...' : 'Save subscription'}</button>
      </div>
    </form>
  </div>;
}

function CompanyEditor({ company, onClose, onSave, pending }) {
  const [form, setForm] = useState({
    name: company.name || '',
    branch: company.branch || 'Main Branch',
    logoUrl: company.logoUrl || '',
    email: company.email || '',
    phone: company.phone || '',
    address: company.address || '',
    country: company.country || '',
    businessType: company.businessType || '',
    tinNumber: company.tinNumber || ''
  });
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }));

  return <div className="super-admin-modal-backdrop" role="presentation" onMouseDown={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section className="super-admin-modal" role="dialog" aria-modal="true" aria-labelledby="edit-company-title">
      <div className="modal-head">
        <h2 id="edit-company-title">Edit company</h2>
        <p>{company.companyCode} · {company.name}</p>
      </div>
      <form className="super-admin-form" onSubmit={event => {
        event.preventDefault();
        onSave(form);
      }}>
        <div className="form-grid">
          <label>Company name<input required maxLength="255" value={form.name} onChange={event => set('name', event.target.value)} /></label>
          <label>Branch<input required maxLength="160" value={form.branch} onChange={event => set('branch', event.target.value)} /></label>
          <LogoField value={form.logoUrl} onChange={value => set('logoUrl', value)} />
          <label>Company email<input type="email" value={form.email} onChange={event => set('email', event.target.value)} /></label>
          <label>Phone<input value={form.phone} onChange={event => set('phone', event.target.value)} /></label>
          <label>Country<input value={form.country} onChange={event => set('country', event.target.value)} /></label>
          <label>Business type<input value={form.businessType} onChange={event => set('businessType', event.target.value)} /></label>
          <label>TIN number<input value={form.tinNumber} onChange={event => set('tinNumber', event.target.value)} /></label>
          <label className="super-admin-wide-field">Address<textarea rows="3" value={form.address} onChange={event => set('address', event.target.value)} /></label>
        </div>
        <ErrorMessage>{form.error}</ErrorMessage>
        <div className="form-actions modal-actions">
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary" type="submit" disabled={pending}>{pending ? 'Saving...' : 'Save changes'}</button>
        </div>
      </form>
    </section>
  </div>;
}

export function SuperAdminLogin({ onLogin, authError = '' }) {
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async event => {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const session = await superAdminLogin(username.trim(), password);
      if (session.roleType !== 'SUPER_ADMIN') {
        throw new Error('This account is not authorized for the Super Admin portal.');
      }
      onLogin(session);
    } catch (loginError) {
      setError(loginError.message || 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  return <div className="login-page super-admin-login-page">
    <section className="login-brand-panel super-admin-brand-panel">
      <div className="login-full-brand">
        <span className="brand-mark full-brand-mark" aria-hidden="true">N</span>
        <div><h1>NEXORA <span>PLATFORM</span></h1><p>SECURE PLATFORM ADMINISTRATION</p></div>
      </div>
      <div className="login-company">
        <span>PLATFORM ACCESS</span>
        <h2>Secure platform operations</h2>
        <p>Sign in to manage and monitor the NEXORA platform.</p>
      </div>
    </section>
    <form className="login-card super-admin-login-card" onSubmit={submit} autoComplete="on">
      <div className="login-form-heading">
        <span>SECURE ADMINISTRATION</span>
        <h2>Super Administrator Login</h2>
        <p>Use your platform administrator account to continue.</p>
      </div>
      <div className="login-avatar"><ShieldCheck aria-hidden="true" /></div>
      {location.state?.logoutMessage && <div className="success-banner" role="status">{location.state.logoutMessage}</div>}
      {location.state?.passwordResetMessage && <div className="success-banner" role="status">{location.state.passwordResetMessage}</div>}
      <ErrorMessage>{authError}</ErrorMessage>
      <ErrorMessage>{error}</ErrorMessage>
      <label htmlFor="super-admin-username">Username
        <input id="super-admin-username" className="login-credential-input" name="username"
          autoComplete="username" value={username}
          onChange={event => { setUsername(event.target.value); setError(''); }}
          placeholder="Enter username" required disabled={loading} />
      </label>
      <label htmlFor="super-admin-password">Password
        <div className="password-row">
          <input id="super-admin-password" className="login-credential-input" name="password"
            type={showPassword ? 'text' : 'password'} autoComplete="current-password"
            value={password} onChange={event => { setPassword(event.target.value); setError(''); }}
            placeholder="Enter password" required disabled={loading} />
          <button type="button" onClick={() => setShowPassword(value => !value)}
            aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}
            disabled={loading}>{showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</button>
        </div>
      </label>
      <button className="primary login-button" type="submit" disabled={loading}>
        {loading && <span className="super-admin-spinner" aria-hidden="true" />}
        {loading ? 'Signing in...' : 'Sign In'}
      </button>
      <Link className="super-admin-login-link" to="/forgot-password?accountType=SUPER_ADMIN">Forgot password?</Link>
    </form>
  </div>;
}

export default function SuperAdmin({ onLogout, isLoggingOut = false, session, authError = '' }) {
  const [activeView, setActiveView] = useState('overview');
  const [data, setData] = useState(null);
  const [account, setAccount] = useState(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [searchDraft, setSearchDraft] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingCompany, setEditingCompany] = useState(null);
  const [companyForm, setCompanyForm] = useState(emptyCompanyForm);
  const [showInitialPassword, setShowInitialPassword] = useState(false);
  const [profileForm, setProfileForm] = useState({ fullName: '', email: '' });
  const [passwordForm, setPasswordForm] = useState(emptyPasswordForm);
  const [adminSecurityAction, setAdminSecurityAction] = useState(null);
  const [stepUpPassword, setStepUpPassword] = useState('');
  const [historyFor, setHistoryFor] = useState(null);
  const [passwordHistory, setPasswordHistory] = useState([]);
  const [revision, setRevision] = useState(0);
  const [rolePermissionChanges, setRolePermissionChanges] = useState({});
  const [companyDetails, setCompanyDetails] = useState(null);
  const [statusChange, setStatusChange] = useState(null);
  const [subscriptionCompany, setSubscriptionCompany] = useState(null);
  const [subscriptionForm, setSubscriptionForm] = useState(null);
  const [platformSettings, setPlatformSettings] = useState(null);
  const [platformSettingsForm, setPlatformSettingsForm] = useState(emptyPlatformSettings);

  useEffect(() => {
    let active = true;
    if (activeView === 'register') {
      setLoading(false);
      return () => { active = false; };
    }
    if (activeView === 'platform-settings') {
      setPlatformSettings(null);
      setPlatformSettingsForm(emptyPlatformSettings);
    }
    setLoading(true);
    setError('');
    const load = async () => {
      try {
        if (activeView === 'overview') {
          const result = await getPlatformDashboard();
          if (active) setData(result);
        } else if (activeView === 'companies') {
          const result = await getPlatformCompanies({ page, pageSize: 20, search, status: statusFilter });
          if (active) setData(result);
        } else if (activeView === 'subscriptions') {
          const result = await getPlatformSubscriptions({ page, pageSize: 20, search, status: statusFilter });
          if (active) setData(result);
        } else if (activeView === 'codes') {
          const result = await getPlatformVerificationCodes({
            page, pageSize: 20, search, status: statusFilter
          });
          if (active) setData(result);
        } else if (activeView === 'admins') {
          const result = await getPlatformCompanyAdmins({ page, pageSize: 20, search, status: statusFilter });
          if (active) setData(result);
        } else if (activeView === 'account') {
          const result = await getPlatformAccount();
          if (active) {
            setAccount(result.account);
            setProfileForm({ fullName: result.account.fullName, email: result.account.email || '' });
          }
        } else if (activeView === 'permissions') {
          const result = await getPlatformRolesAndPermissions();
          if (active) setData(result);
        } else if (activeView === 'platform-settings') {
          const result = await getPlatformSettings();
          if (active) {
            setPlatformSettings(result.settings);
            setPlatformSettingsForm({
              platformName: result.settings.platformName || '',
              supportEmail: result.settings.supportEmail || '',
              supportPhone: result.settings.supportPhone || '',
              website: result.settings.website || ''
            });
          }
        }
      } catch (loadError) {
        if (active) setError(loadError.message || 'Unable to load platform data.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [activeView, page, search, statusFilter, revision]);

  const changeView = view => {
    setActiveView(view);
    setPage(1);
    setSearch('');
    setSearchDraft('');
    setStatusFilter('');
    setData(null);
    setError('');
    setNotice('');
  };

  const runSearch = event => {
    event.preventDefault();
    setPage(1);
    setSearch(searchDraft.trim());
  };

  const refresh = () => setRevision(value => value + 1);
  const copyValue = async value => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice('Copied to clipboard.');
    } catch {
      setError('Clipboard access is unavailable in this browser.');
    }
  };

  const submitRegistration = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await createPlatformCompany({
        ...companyForm,
        subscriptionStartDate: companyForm.subscriptionStartDate || null,
        subscriptionExpiryDate: companyForm.subscriptionExpiryDate || null
      });
      setData(result);
      setCompanyForm(emptyCompanyForm);
      setNotice('Company registered. Copy the CVC below and share it with the company administrator securely.');
    } catch (saveError) {
      setError(saveError.message || 'Company registration failed.');
    } finally {
      setSaving(false);
    }
  };

  const saveCompany = async updates => {
    setSaving(true);
    setError('');
    try {
      await updatePlatformCompany(editingCompany.id, updates);
      setEditingCompany(null);
      setNotice('Company details updated.');
      refresh();
    } catch (saveError) {
      setError(saveError.message || 'Company update failed.');
    } finally {
      setSaving(false);
    }
  };

  const openCompanyEditor = async company => {
    setSaving(true);
    setError('');
    try {
      const result = await getPlatformCompanyDetails(company.id);
      setEditingCompany(result.company);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load company details.');
    } finally {
      setSaving(false);
    }
  };

  const openCompanyDetails = async company => {
    setCompanyDetails({ loading: true, company, activity: null, audit: [], auditError: '', error: '' });
    try {
      const [detailResult, activityResult] = await Promise.all([
        getPlatformCompanyDetails(company.id),
        getPlatformCompanyActivity(company.id)
      ]);
      let audit = [];
      let auditError = '';
      try {
        const auditResult = await getPlatformCompanyAuditLogs(company.id);
        audit = auditResult.items || [];
      } catch (loadError) {
        auditError = loadError.message || 'Company audit history is unavailable.';
      }
      setCompanyDetails({
        loading: false, company: detailResult.company,
        activity: activityResult.activity, audit, auditError, error: ''
      });
    } catch (loadError) {
      setCompanyDetails(current => ({
        ...current, loading: false,
        error: loadError.message || 'Company details could not be loaded.'
      }));
    }
  };

  const beginCompanyStatusChange = company => {
    const currentStatus = String(company.status || '').toUpperCase().replaceAll(' ', '_');
    setStatusChange({
      company,
      status: currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      reason: '',
      error: ''
    });
  };

  const submitCompanyStatusChange = async event => {
    event.preventDefault();
    if (!statusChange) return;
    setSaving(true);
    setStatusChange(current => ({ ...current, error: '' }));
    try {
      await updatePlatformCompanyStatus(statusChange.company.id, {
        status: statusChange.status,
        reason: statusChange.reason || undefined
      });
      const statusLabel = statusChange.status.toLowerCase().replaceAll('_', ' ');
      const selectedCompany = statusChange.company;
      setNotice(`${selectedCompany.name} is now ${statusLabel}.`);
      setStatusChange(null);
      refresh();
      if (companyDetails?.company?.id === selectedCompany.id) openCompanyDetails(selectedCompany);
    } catch (saveError) {
      setStatusChange(current => current ? {
        ...current, error: saveError.message || 'Company status update failed.'
      } : current);
    } finally {
      setSaving(false);
    }
  };

  const openSubscriptionEditor = company => {
    setSubscriptionCompany(company);
    setSubscriptionForm({
      plan: company.subscriptionPlan || '',
      status: String(company.subscriptionStatus || 'TRIAL').toUpperCase(),
      startDate: dateInputValue(company.subscriptionStartDate),
      expiryDate: dateInputValue(company.subscriptionExpiryDate),
      error: ''
    });
  };

  const submitSubscription = async event => {
    event.preventDefault();
    if (!subscriptionCompany || !subscriptionForm) return;
    setSaving(true);
    setSubscriptionForm(current => ({ ...current, error: '' }));
    try {
      await updatePlatformCompanySubscription(subscriptionCompany.id, subscriptionForm);
      setNotice(`Subscription updated for ${subscriptionCompany.name}.`);
      setSubscriptionCompany(null);
      setSubscriptionForm(null);
      refresh();
    } catch (saveError) {
      setSubscriptionForm(current => current ? {
        ...current, error: saveError.message || 'Subscription update failed.'
      } : current);
    } finally {
      setSaving(false);
    }
  };

  const toggleAdminStatus = async admin => {
    const nextStatus = admin.status === 'Active' ? 'Inactive' : 'Active';
    if (nextStatus === 'Inactive' && !window.confirm(`Deactivate ${admin.fullName}? Their active sessions will be revoked.`)) return;
    setSaving(true);
    setError('');
    try {
      await updatePlatformCompanyAdminStatus(admin.id, nextStatus);
      setNotice(`${admin.fullName} is now ${nextStatus.toLowerCase()}.`);
      refresh();
    } catch (saveError) {
      setError(saveError.message || 'Administrator status update failed.');
    } finally {
      setSaving(false);
    }
  };

  const resetAdminPassword = admin => {
    setStepUpPassword('');
    setAdminSecurityAction({ admin, action: 'reset', error: '' });
  };

  const revokeAdminSessions = admin => {
    if (!window.confirm(`Revoke every active session for ${admin.fullName}? They will need to sign in again.`)) return;
    setStepUpPassword('');
    setAdminSecurityAction({ admin, action: 'revoke', error: '' });
  };

  const closeAdminSecurityAction = () => {
    setAdminSecurityAction(null);
    setStepUpPassword('');
  };

  const submitAdminSecurityAction = async event => {
    event.preventDefault();
    if (!adminSecurityAction || !stepUpPassword) return;
    setSaving(true);
    setError('');
    setAdminSecurityAction(current => current ? { ...current, error: '' } : current);
    try {
      if (adminSecurityAction.action === 'reset') {
        await resetPlatformCompanyAdminPassword(adminSecurityAction.admin.id, stepUpPassword);
        setNotice('Recovery instructions were sent to the administrator’s registered email.');
      } else {
        const result = await revokePlatformCompanyAdminSessions(adminSecurityAction.admin.id, stepUpPassword);
        setNotice(`${result.revokedSessions} active session${result.revokedSessions === 1 ? '' : 's'} revoked.`);
      }
      closeAdminSecurityAction();
      refresh();
    } catch (saveError) {
      setAdminSecurityAction(current => current
        ? { ...current, error: saveError.message || 'The security action failed.' }
        : current);
    } finally {
      setSaving(false);
    }
  };

  const showAdminPasswordHistory = async admin => {
    setSaving(true);
    setError('');
    try {
      const result = await getPlatformCompanyAdminPasswordHistory(admin.id);
      setPasswordHistory(result.items || []);
      setHistoryFor(admin);
    } catch (loadError) {
      setError(loadError.message || 'Password reset history could not be loaded.');
    } finally {
      setSaving(false);
    }
  };

  const saveAccount = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await updatePlatformAccount(profileForm);
      setAccount(result.account);
      setProfileForm({ fullName: result.account.fullName, email: result.account.email || '' });
      setNotice('Account settings saved.');
    } catch (saveError) {
      setError(saveError.message || 'Account update failed.');
    } finally {
      setSaving(false);
    }
  };

  const savePlatformSettings = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await updatePlatformSettings(platformSettingsForm);
      setPlatformSettings(result.settings);
      setPlatformSettingsForm({
        platformName: result.settings.platformName || '',
        supportEmail: result.settings.supportEmail || '',
        supportPhone: result.settings.supportPhone || '',
        website: result.settings.website || ''
      });
      setNotice('Platform settings saved.');
    } catch (saveError) {
      setError(saveError.message || 'Platform settings could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await changePlatformPassword(passwordForm);
      setPasswordForm(emptyPasswordForm);
      setNotice('Password changed successfully.');
    } catch (saveError) {
      setError(saveError.message || 'Password change failed.');
    } finally {
      setSaving(false);
    }
  };

  const updateCompanyForm = (key, value) => setCompanyForm(current => ({ ...current, [key]: value }));
  const dataItems = data?.items || [];
  const pageInfo = { page: data?.page || page, totalPages: data?.totalPages || 0 };

  return <main className="super-admin-page">
    <header className="super-admin-header">
      <div>
        <span><ShieldCheck aria-hidden="true" /> NEXORA PLATFORM</span>
        <h1>Super Admin Dashboard</h1>
      </div>
      <div className="super-admin-account-summary">
        <span>{session?.username || 'Super Administrator'}</span>
        <strong>SUPER ADMIN</strong>
      </div>
    </header>
    <nav className="super-admin-nav" aria-label="Super Admin navigation">
      {dashboardSections.map(section => <button key={section.id} type="button"
        className={activeView === section.id ? 'active' : ''}
        aria-current={activeView === section.id ? 'page' : undefined}
        onClick={() => changeView(section.id)}>{section.label}</button>)}
      <button type="button" className="super-admin-nav-logout" onClick={onLogout} disabled={isLoggingOut}>
        {isLoggingOut ? 'Signing out...' : 'Logout'}
      </button>
    </nav>
    <ErrorMessage>{authError}</ErrorMessage>
    {notice && <div className="success-banner" role="status">{notice}</div>}
    <ErrorMessage>{error}</ErrorMessage>
    {loading && <div className="page-loading" role="status">Loading platform data...</div>}

    {!loading && activeView === 'overview' && <section aria-label="Platform overview">
      {data?.counts ? <div className="super-admin-metrics">
        {[
          ['Registered companies', data.counts.total, <Building2 key="building" />],
          ['Active companies', data.counts.active, <ShieldCheck key="shield" />],
          ['Inactive companies', data.counts.inactive, <Users key="users" />],
          ['Pending approval', data.counts.pending, <Users key="pending" />],
          ['Suspended companies', data.counts.suspended, <ShieldCheck key="company-suspended" />],
          ['Active subscriptions', data.counts.activeSubscriptions, <KeyRound key="key" />],
          ['Trial subscriptions', data.counts.trialSubscriptions, <KeyRound key="trial" />],
          ['Expired subscriptions', data.counts.expiredSubscriptions, <KeyRound key="expired" />],
          ['Suspended subscriptions', data.counts.suspendedSubscriptions, <ShieldCheck key="suspended" />]
        ].map(([label, count, icon]) => <article key={label}>
          <span>{icon}</span><div><small>{label}</small><strong>{count}</strong></div>
        </article>)}
      </div> : <section className="panel super-admin-empty-state"><h2>Platform overview</h2><p>No company records are available yet.</p></section>}
      <section className="panel super-admin-company-panel">
        <div className="panel-head"><div><h2>Recently registered companies</h2><p>Live records from the platform database.</p></div>
          <button type="button" onClick={() => changeView('companies')}>View all companies</button></div>
        <div className="super-admin-table-wrap"><table className="super-admin-table">
          <thead><tr><th>Company</th><th>Business type</th><th>Status</th><th>Subscription</th><th>Registered</th></tr></thead>
          <tbody>{data?.recentCompanies?.length ? data.recentCompanies.map(company => <tr key={company.id}>
            <td><strong>{company.name}</strong><small>{company.companyCode}</small></td>
            <td>{company.businessType || 'Unspecified'}</td>
            <td><StatusBadge>{company.status}</StatusBadge></td>
            <td>{company.subscriptionPlan}<small>{company.subscriptionStatus}</small></td>
            <td>{formatDate(company.createdAt)}</td>
          </tr>) : <EmptyTable columns={5} message="No companies have been registered yet." />}</tbody>
        </table></div>
        {data?.companiesByType?.length > 0 && <div className="super-admin-type-list">
          <h3>Companies by business type</h3>
          {data.companiesByType.map(item => <span key={item.businessType}>{item.businessType}: <strong>{item.count}</strong></span>)}
        </div>}
      </section>
    </section>}

    {!loading && activeView === 'companies' && <section className="panel super-admin-company-panel">
      <div className="panel-head"><div><h2>Company Management</h2><p>{data?.total ?? 0} database-backed company records</p></div>
      <button className="primary" type="button" onClick={() => changeView('register')}>Add Company</button></div>
      <form className="super-admin-filters" onSubmit={runSearch}>
        <label><Search aria-hidden="true" /><input value={searchDraft} onChange={event => setSearchDraft(event.target.value)} placeholder="Search company, code, TIN or email" /></label>
        <select value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setPage(1); }}>
          <option value="">All company statuses</option>
          <option>Pending review</option>
          <option>Active</option>
          <option>Inactive</option>
          <option>Suspended</option>
        </select>
        <button type="submit">Search</button>
      </form>
      <div className="super-admin-table-wrap"><table className="super-admin-table">
        <thead><tr><th>Company</th><th>System Administrator</th><th>Business type</th><th>Subscription</th><th>Company status</th><th>Members</th><th>Last login</th><th>Last API activity</th><th>Actions</th></tr></thead>
        <tbody>{dataItems.length ? dataItems.map(company => <tr key={company.id}>
          <td><strong>{company.name}</strong><small>{company.companyCode} · {company.branch}</small></td>
          <td>{company.systemAdmin?.fullName || '—'}<small>{company.systemAdmin?.username || ''}</small></td>
          <td>{company.businessType || 'Unspecified'}</td>
          <td>{company.subscriptionPlan}<small>{company.subscriptionStatus}{company.subscriptionExpiryDate ? ` · until ${formatDate(company.subscriptionExpiryDate)}` : ''}</small></td>
          <td><StatusBadge>{company.status}</StatusBadge></td>
          <td>{company.activeMembershipCount ?? 0} / {company.membershipCount ?? 0} active</td>
          <td>{formatDate(company.lastLoginAt)}</td>
          <td>{formatDate(company.lastApiActivityAt)}</td>
          <td className="super-admin-actions">
            <button type="button" disabled={saving} onClick={() => openCompanyDetails(company)}>View details</button>
            <button type="button" disabled={saving} onClick={() => openCompanyEditor(company)}>Edit</button>
            <button type="button" disabled={saving} onClick={() => beginCompanyStatusChange(company)}>
              {company.status === 'Active' ? 'Deactivate' : 'Activate'}
            </button>
            <button type="button" disabled title="Archival is unavailable until a safe archive field is confirmed in the database schema. Company data will not be deleted.">
              Archive unavailable
            </button>
          </td>
        </tr>) : <EmptyTable columns={9} message={search ? 'No matching companies found.' : 'No companies have been registered yet.'} />}</tbody>
      </table></div>
      <Pager {...pageInfo} onPageChange={setPage} />
    </section>}

    {!loading && activeView === 'subscriptions' && <section className="panel super-admin-company-panel">
      <div className="panel-head"><div><h2>Subscription Management</h2><p>{data?.total ?? 0} real company subscription records. Payment verification is not represented here.</p></div></div>
      <form className="super-admin-filters" onSubmit={runSearch}>
        <label><Search aria-hidden="true" /><input value={searchDraft} onChange={event => setSearchDraft(event.target.value)} placeholder="Search company or code" /></label>
        <select value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setPage(1); }}>
          <option value="">All subscription statuses</option>
          <option value="TRIAL">Trial</option><option value="ACTIVE">Active</option>
          <option value="EXPIRED">Expired</option><option value="CANCELLED">Cancelled</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
        <button type="submit">Search</button>
      </form>
      <div className="super-admin-table-wrap"><table className="super-admin-table">
        <thead><tr><th>Company</th><th>Plan</th><th>Subscription</th><th>Starts</th><th>Expires</th><th>Platform access</th><th>Actions</th></tr></thead>
        <tbody>{dataItems.length ? dataItems.map(company => <tr key={company.id}>
          <td><strong>{company.name}</strong><small>{company.companyCode}</small></td>
          <td>{company.subscriptionPlan}</td><td>{company.subscriptionStatus}</td>
          <td>{formatDate(company.subscriptionStartDate)}</td><td>{formatDate(company.subscriptionExpiryDate)}</td>
          <td><StatusBadge>{company.status}</StatusBadge></td>
          <td><button type="button" disabled={saving} onClick={() => openSubscriptionEditor(company)}>Manage subscription</button></td>
        </tr>) : <EmptyTable columns={7} message={search ? 'No matching subscriptions found.' : 'No subscription records are available.'} />}</tbody>
      </table></div>
      <Pager {...pageInfo} onPageChange={setPage} />
    </section>}

    {!loading && activeView === 'platform-settings' && <section className="panel super-admin-company-panel">
      <div className="panel-head"><div><h2>Platform Settings</h2><p>Manage platform branding and support contact information.</p></div></div>
      {platformSettings && <form className="super-admin-form" onSubmit={savePlatformSettings}>
        <div className="form-grid">
          <label>Platform name<input required minLength="2" maxLength="120" value={platformSettingsForm.platformName}
            onChange={event => setPlatformSettingsForm(current => ({ ...current, platformName: event.target.value }))} /></label>
          <label>Support email<input type="email" maxLength="255" value={platformSettingsForm.supportEmail}
            onChange={event => setPlatformSettingsForm(current => ({ ...current, supportEmail: event.target.value }))} /></label>
          <label>Support phone<input maxLength="40" value={platformSettingsForm.supportPhone}
            onChange={event => setPlatformSettingsForm(current => ({ ...current, supportPhone: event.target.value }))} /></label>
          <label>Website<input type="url" maxLength="255" value={platformSettingsForm.website}
            onChange={event => setPlatformSettingsForm(current => ({ ...current, website: event.target.value }))} /></label>
        </div>
        <p>These settings apply to platform branding and support details only; they do not change company-specific settings, subscription access, or authentication policy.</p>
        <div className="form-actions"><button type="submit" className="primary" disabled={saving}>
          {saving ? 'Saving...' : 'Save Platform Settings'}
        </button></div>
        <small>Last saved: {formatDate(platformSettings.updatedAt)}</small>
      </form>}
    </section>}

    {!loading && activeView === 'register' && <section className="panel super-admin-company-panel">
      <div className="panel-head"><div><h2>Register New Company</h2><p>Company details and its initial System Administrator account are created atomically.</p></div></div>
      {data?.verificationCode && <div className="cvc-success">
        <div><small>Company Verification Code</small><h2>{data.company?.name}</h2><strong>{data.company?.companyCode}</strong><code>{data.verificationCode}</code></div>
        <button type="button" onClick={() => copyValue(data.verificationCode)}><Copy aria-hidden="true" /> Copy CVC</button>
      </div>}
      <form className="super-admin-form" onSubmit={submitRegistration}>
        <h3>Company information</h3>
        <div className="form-grid">
          <label>Company code<input value="Generated automatically after registration" readOnly disabled /></label>
          <label>Company name<input required maxLength="255" value={companyForm.name} onChange={event => updateCompanyForm('name', event.target.value)} /></label>
          <label>Legal name<input maxLength="255" value={companyForm.legalName} onChange={event => updateCompanyForm('legalName', event.target.value)} /></label>
          <SearchableBusinessType value={companyForm.businessType} onChange={value => updateCompanyForm('businessType', value)} />
          <LogoField value={companyForm.logoUrl} onChange={value => updateCompanyForm('logoUrl', value)} />
          <label>Company email<input type="email" value={companyForm.email} onChange={event => updateCompanyForm('email', event.target.value)} /></label>
          <label>Phone<input value={companyForm.phone} onChange={event => updateCompanyForm('phone', event.target.value)} /></label>
          <label>Country<input value={companyForm.country} onChange={event => updateCompanyForm('country', event.target.value)} /></label>
          <label>Region<input value={companyForm.region} onChange={event => updateCompanyForm('region', event.target.value)} /></label>
          <label>City<input value={companyForm.city} onChange={event => updateCompanyForm('city', event.target.value)} /></label>
          <label>Registration number<input value={companyForm.registrationNumber} onChange={event => updateCompanyForm('registrationNumber', event.target.value)} /></label>
          <label>Official TIN number<input required inputMode="numeric" pattern="[0-9]{10}" title="Enter exactly 10 digits." value={companyForm.tinNumber} onChange={event => updateCompanyForm('tinNumber', event.target.value)} /></label>
          <label>Initial branch name<input required maxLength="160" value={companyForm.branch} onChange={event => updateCompanyForm('branch', event.target.value)} /></label>
          <label className="super-admin-wide-field">Branch address<textarea rows="2" value={companyForm.branchAddress} onChange={event => updateCompanyForm('branchAddress', event.target.value)} /></label>
          <label>Subscription plan<input required value={companyForm.subscriptionPlan} onChange={event => updateCompanyForm('subscriptionPlan', event.target.value)} /></label>
          <label>Company status<select value={companyForm.status} onChange={event => updateCompanyForm('status', event.target.value)}><option>Active</option><option>Inactive</option></select></label>
          <label>Subscription status<select value={companyForm.subscriptionStatus} onChange={event => updateCompanyForm('subscriptionStatus', event.target.value)}><option>Active</option><option>Expired</option><option>Suspended</option></select></label>
          <label>Subscription starts<input type="date" value={companyForm.subscriptionStartDate} onChange={event => updateCompanyForm('subscriptionStartDate', event.target.value)} /></label>
          <label>Subscription expires<input type="date" value={companyForm.subscriptionExpiryDate} onChange={event => updateCompanyForm('subscriptionExpiryDate', event.target.value)} /></label>
          <label className="super-admin-wide-field">Address<textarea rows="3" value={companyForm.address} onChange={event => updateCompanyForm('address', event.target.value)} /></label>
        </div>
        <h3>Initial System Administrator</h3>
        <div className="form-grid">
          <label>Full name<input required value={companyForm.systemAdminFullName} onChange={event => updateCompanyForm('systemAdminFullName', event.target.value)} /></label>
          <label>Username<input required autoComplete="off" value={companyForm.systemAdminUsername} onChange={event => updateCompanyForm('systemAdminUsername', event.target.value)} /></label>
          <label>Email<input type="email" required value={companyForm.systemAdminEmail} onChange={event => updateCompanyForm('systemAdminEmail', event.target.value)} /></label>
          <label>Initial password (12+ characters, upper/lowercase, number, and symbol)
            <div className="password-row"><input required minLength="12" maxLength="128" autoComplete="new-password"
              type={showInitialPassword ? 'text' : 'password'} value={companyForm.initialPassword}
              onChange={event => updateCompanyForm('initialPassword', event.target.value)} />
              <button type="button" aria-label={showInitialPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowInitialPassword(value => !value)}>
                {showInitialPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </button></div>
          </label>
        </div>
        <div className="form-actions"><button className="primary" type="submit" disabled={saving}>{saving ? 'Registering...' : 'Register Company'}</button></div>
      </form>
    </section>}

    {!loading && activeView === 'codes' && <section className="panel super-admin-company-panel">
      <div className="panel-head"><div><h2>Verification Codes</h2><p>Current CVCs loaded from the platform database.</p></div></div>
      <form className="super-admin-filters" onSubmit={runSearch}>
        <label><Search aria-hidden="true" /><input value={searchDraft} onChange={event => setSearchDraft(event.target.value)}
          placeholder="Search company name or company code" /></label>
        <select aria-label="Filter by company status" value={statusFilter}
          onChange={event => { setStatusFilter(event.target.value); setPage(1); }}>
          <option value="">All company statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="PENDING_REVIEW">Pending review</option>
        </select>
        <button type="submit">Search</button>
      </form>
      <div className="super-admin-table-wrap"><table className="super-admin-table">
        <thead><tr><th>Company</th><th>Company code</th><th>Verification code</th><th>Status</th><th>Registered</th><th></th></tr></thead>
        <tbody>{dataItems.length ? dataItems.map(item => <tr key={item.id}>
          <td><strong>{item.companyName}</strong></td><td>{item.companyCode}</td><td><code>{item.verificationCode || 'Not available'}</code></td>
          <td><StatusBadge>{item.status}</StatusBadge>
            <small>{item.verificationStatus || 'NOT_ISSUED'} code · {item.subscriptionStatus} subscription</small></td>
          <td>{formatDate(item.createdAt)}</td>
          <td><button type="button" disabled={!item.verificationCode}
            aria-label={`Copy ${item.companyName} verification code`}
            onClick={() => copyValue(item.verificationCode)}><Copy aria-hidden="true" /> Copy</button></td>
        </tr>) : <EmptyTable columns={6} message={search ? 'No matching companies found.' : 'No verification codes are available.'} />}</tbody>
      </table></div>
      <Pager {...pageInfo} onPageChange={setPage} />
    </section>}

    {!loading && activeView === 'admins' && <section className="panel super-admin-company-panel super-admin-system-admins">
      <div className="panel-head"><div><h2>Company Users &amp; Administrators</h2><p>Search and manage company account status, recovery, password history, and active sessions.</p></div></div>
      <form className="super-admin-filters" onSubmit={runSearch}>
        <label><Search aria-hidden="true" /><input value={searchDraft} onChange={event => setSearchDraft(event.target.value)} placeholder="Search name, username, email or company" /></label>
        <select value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setPage(1); }}>
          <option value="">All account statuses</option><option>Active</option><option>Inactive</option>
        </select>
        <button type="submit">Search</button>
      </form>
      <div className="super-admin-table-wrap"><table className="super-admin-table super-admin-admin-table">
        <thead><tr><th>User</th><th>Company</th><th>Status</th><th>Last login</th><th>Actions</th></tr></thead>
        <tbody>{dataItems.length ? dataItems.map(admin => <tr key={admin.id}>
          <td><strong>{admin.fullName}</strong><small>{admin.username} · {admin.email || 'No email address'}</small></td>
          <td>{admin.companyName}<small>{admin.companyCode}</small></td><td><StatusBadge>{admin.status}</StatusBadge></td>
          <td>{formatDate(admin.lastLoginAt)}</td>
          <td className="super-admin-actions">
            <button type="button" disabled={saving} onClick={() => toggleAdminStatus(admin)}>{admin.status === 'Active' ? 'Deactivate' : 'Activate'}</button>
            <button type="button" disabled={saving} onClick={() => resetAdminPassword(admin)}>Send reset instructions</button>
            <button type="button" disabled={saving} onClick={() => showAdminPasswordHistory(admin)}>Reset history</button>
            <button type="button" disabled={saving} onClick={() => revokeAdminSessions(admin)}>Revoke sessions</button>
          </td>
        </tr>) : <EmptyTable columns={5} message="No company users match this search." />}</tbody>
      </table></div>
      <Pager {...pageInfo} onPageChange={setPage} />
    </section>}

    {!loading && activeView === 'permissions' && <section className="panel super-admin-company-panel">
      <div className="panel-head"><div><h2>Roles &amp; Permissions</h2><p>Real platform RBAC grants loaded from PostgreSQL.</p></div></div>
      <div className="super-admin-table-wrap">
        <table className="super-admin-table">
          <thead><tr><th>Role</th><th>Permissions</th><th>Actions</th></tr></thead>
          <tbody>{(data?.roles || []).map(role => {
            const assigned = new Set(rolePermissionChanges[role.id] ?? (role.permissions || []));
            const protectedRole = role.role_code === 'PLATFORM_OWNER';
            return <tr key={role.id}>
              <td><strong>{role.role_name}</strong><small>{role.role_code}</small>{protectedRole && <small>Protected: always has full platform access</small>}</td>
              <td>{(data.permissions || []).map(permission =>
                <label key={permission.id} style={{display:'block',margin:'4px 0'}}>
                  <input type="checkbox" checked={assigned.has(permission.permission_code)}
                    disabled={protectedRole}
                    onChange={event => {
                      const next = new Set(rolePermissionChanges[role.id] ?? (role.permissions || []));
                      event.target.checked ? next.add(permission.permission_code) : next.delete(permission.permission_code);
                      setRolePermissionChanges(current => ({...current,[role.id]:[...next]}));
                    }} /> {permission.permission_code}
                </label>)}</td>
              <td><button type="button" disabled={saving || protectedRole} title={protectedRole ? 'PLATFORM_OWNER permissions are protected' : 'Save permissions'} onClick={async () => {
                setSaving(true); setError('');
                try {
                  await updatePlatformRolePermissions(role.id, rolePermissionChanges[role.id] ?? (role.permissions || []));
                  setNotice(`${role.role_name} permissions updated.`);
                  const result = await getPlatformRolesAndPermissions();
                  setData(result);
                  setRolePermissionChanges(current => ({...current,[role.id]:undefined}));
                  refresh();
                } catch (saveError) { setError(saveError.message || 'Permission update failed.'); }
                finally { setSaving(false); }
              }}>Save permissions</button></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>}

    {!loading && activeView === 'account' && <section className="super-admin-account-grid">
      <form className="panel super-admin-account-form" onSubmit={saveAccount}>
        <h2>Account Settings</h2>
        <p>Update your Super Admin profile information.</p>
        <label>Full name<input required value={profileForm.fullName} onChange={event => setProfileForm(current => ({ ...current, fullName: event.target.value }))} /></label>
        <label>Username<input value={account?.username || ''} readOnly /></label>
        <label>Email<input type="email" value={profileForm.email} onChange={event => setProfileForm(current => ({ ...current, email: event.target.value }))} /></label>
        <button className="primary" type="submit" disabled={saving}>Save profile</button>
      </form>
      <form className="panel super-admin-account-form" onSubmit={savePassword}>
        <h2>Change password</h2>
        <p>Uses the configured Super Admin password policy and recent-password history.</p>
        <label>Current password<input type="password" autoComplete="current-password" required value={passwordForm.currentPassword}
          onChange={event => setPasswordForm(current => ({ ...current, currentPassword: event.target.value }))} /></label>
        <label>New password<input type="password" autoComplete="new-password" required value={passwordForm.newPassword}
          onChange={event => setPasswordForm(current => ({ ...current, newPassword: event.target.value }))} /></label>
        <label>Confirm new password<input type="password" autoComplete="new-password" required value={passwordForm.confirmPassword}
          onChange={event => setPasswordForm(current => ({ ...current, confirmPassword: event.target.value }))} /></label>
        <label className="super-admin-checkbox"><input type="checkbox" checked={passwordForm.revokeOtherSessions}
          onChange={event => setPasswordForm(current => ({ ...current, revokeOtherSessions: event.target.checked }))} />
          Revoke other active sessions</label>
        <button className="primary" type="submit" disabled={saving}>Change password</button>
      </form>
    </section>}

    {editingCompany && <CompanyEditor company={editingCompany} onClose={() => setEditingCompany(null)}
      onSave={saveCompany} pending={saving} />}
    {companyDetails?.loading && <div className="super-admin-modal-backdrop" role="presentation">
      <section className="super-admin-modal" role="status" aria-live="polite">Loading company details and activity...</section>
    </div>}
    {companyDetails?.error && <div className="super-admin-modal-backdrop" role="presentation">
      <section className="super-admin-modal" role="dialog" aria-modal="true" aria-labelledby="company-details-error-title">
        <h2 id="company-details-error-title">Company details unavailable</h2>
        <ErrorMessage>{companyDetails.error}</ErrorMessage>
        <div className="form-actions"><button type="button" onClick={() => setCompanyDetails(null)}>Close</button></div>
      </section>
    </div>}
    {companyDetails && !companyDetails.loading && !companyDetails.error && companyDetails.company && <CompanyDetailsDialog
      company={companyDetails.company}
      activity={companyDetails.activity}
      audit={companyDetails.audit}
      auditError={companyDetails.auditError}
      onClose={() => setCompanyDetails(null)}
    />}
    {statusChange && <CompanyStatusDialog change={statusChange} onChange={setStatusChange}
      onClose={() => setStatusChange(null)} onSubmit={submitCompanyStatusChange} pending={saving} />}
    {subscriptionCompany && subscriptionForm && <SubscriptionEditor company={subscriptionCompany}
      form={subscriptionForm} onChange={setSubscriptionForm}
      onClose={() => { setSubscriptionCompany(null); setSubscriptionForm(null); }}
      onSubmit={submitSubscription} pending={saving} />}
    {adminSecurityAction && <div className="super-admin-modal-backdrop">
      <form className="super-admin-modal password-setup-modal" onSubmit={submitAdminSecurityAction}
        role="dialog" aria-modal="true" aria-labelledby="admin-security-action-title">
        <div className="modal-head">
          <h2 id="admin-security-action-title">{adminSecurityAction.action === 'reset' ? 'Send secure recovery instructions' : 'Revoke administrator sessions'}</h2>
          <p>{adminSecurityAction.admin.fullName} · {adminSecurityAction.admin.companyName}</p>
        </div>
        <p>{adminSecurityAction.action === 'reset'
          ? 'A one-time code will be sent to the administrator’s registered email. No password will be displayed or changed until they complete recovery.'
          : 'All active sessions for this account will be ended. Enter your current Super Admin password to authorize this action.'}</p>
        <ErrorMessage>{adminSecurityAction.error}</ErrorMessage>
        <label>Current Super Admin password
          <input type="password" autoComplete="current-password" required value={stepUpPassword}
            onChange={event => setStepUpPassword(event.target.value)} />
        </label>
        <div className="form-actions modal-actions">
          <button type="button" onClick={closeAdminSecurityAction}>Cancel</button>
          <button className="primary" type="submit" disabled={saving}>{saving ? 'Processing...' : 'Confirm'}</button>
        </div>
      </form>
    </div>}
    {historyFor && <div className="super-admin-modal-backdrop">
      <section className="super-admin-modal password-setup-modal" role="dialog" aria-modal="true" aria-labelledby="admin-password-history-title">
        <div className="modal-head"><h2 id="admin-password-history-title">Password reset history</h2>
          <p>{historyFor.fullName} · {historyFor.companyName}</p></div>
        <div className="table-wrap"><table className="super-admin-table">
          <thead><tr><th>Action</th><th>Result</th><th>Performed by</th><th>Date</th></tr></thead>
          <tbody>{passwordHistory.map((item, index) => <tr key={`${item.action}-${item.createdAt}-${index}`}>
            <td>{item.action.replaceAll('_', ' ')}</td><td>{item.status}</td><td>{item.performedBy}</td><td>{formatDate(item.createdAt)}</td>
          </tr>)}</tbody>
        </table>{!passwordHistory.length && <p>No password reset history is available.</p>}</div>
        <div className="form-actions modal-actions"><button className="primary" type="button" onClick={() => setHistoryFor(null)}>Close</button></div>
      </section>
    </div>}
  </main>;
}

import React, { lazy, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity, Bell, Building2, CreditCard, Database, FileText, Settings2, ShieldCheck, UsersRound
} from 'lucide-react';
import {
  getData, getPasswordPolicy, getSession, hasPermission, logActivity, saveData
} from '../services/storage';
import { getCompanySetting, updateCompanySetting, uploadCompanyLogo, getCompanySystemInformation, getSystemHealth } from '../services/authApi';

const ActivityLog = lazy(() => import('./ActivityLog'));
const CompanyPreferences = lazy(() => import('./CompanyPreferences'));
const BackupPanel = lazy(() => import('./GenericModule').then(module => ({ default: module.BackupPanel })));
const DepartmentManagementPanel = lazy(() => import('./AccessManagement').then(module => ({ default: module.DepartmentManagementPanel })));
const RolesPermissionsPanel = lazy(() => import('./AccessManagement').then(module => ({ default: module.RolesPermissionsPanel })));
const UserManagementPanel = lazy(() => import('./AccessManagement').then(module => ({ default: module.UserManagementPanel })));
const PasswordManagementPanel = lazy(() => import('./AccessManagement').then(module => ({ default: module.PasswordManagementPanel })));

const sections = [
  { key: 'general-settings', title: 'General Settings', description: 'Update organization details and contact information.', icon: Building2 },
  { key: 'security-user-management', title: 'Security & User Management', description: 'Review accounts and configure password requirements.', icon: ShieldCheck },
  { key: 'roles-permissions', title: 'Roles & Permissions', description: 'Review user roles and module workflow permissions.', icon: UsersRound },
  { key: 'department-management', title: 'Department Management', description: 'Manage departments and employee assignments.', icon: Building2 },
  { key: 'system-licence-subscription', title: 'System Licence & Subscription', description: 'Check the local installation licence status.', icon: CreditCard },
  { key: 'company-preferences', title: 'Company Preferences', description: 'Set shared company display preferences.', icon: Settings2 },
  { key: 'notification-settings', title: 'Notification Settings', description: 'Choose which operational alerts NEXORA generates.', icon: Bell },
  { key: 'backup-restore', title: 'Backup & Restore', description: 'Create and restore company database backups.', icon: Database },
  { key: 'audit-logs', title: 'Audit Logs', description: 'Search and export recorded user activity.', icon: Activity },
  { key: 'system-information', title: 'System Information', description: 'View application and local storage details.', icon: FileText }
];

function persistSettings(patch) {
  const data = getData();
  data.settings = { ...(data.settings || {}), ...patch };
  saveData(data);
}

function SettingsPageHeading({ title }) {
  return <div className="page-heading"><div><p>System Settings</p><h1>{title}</h1></div><Link className="settings-back-link" to="/settings">All System Settings</Link></div>;
}

export default function SystemSettings() {
  const { section } = useParams();
  const session = getSession();
  const canView = moduleId => hasPermission(session?.username, moduleId, 'view')
    || session?.permissions?.[moduleId]?.view === true;
  const canViewSection = key => canView(`settings-${key}`);
  const hasSettingsAccess = canView('settings') || sections.some(({ key }) => canViewSection(key));

  if (section ? !canViewSection(section) : !hasSettingsAccess) {
    return <div><SettingsPageHeading title="System Settings" /><section className="panel"><div className="error-banner" role="alert">You do not have View permission for this settings section.</div></section></div>;
  }

  if (!section) {
    return <div className="settings-page">
      <div className="page-heading"><div><p>Configuration</p><h1>System Settings</h1><span>Manage organization, user, and application settings.</span></div></div>
      <div className="system-settings-grid">
        {sections.filter(({ key }) => canViewSection(key)).map(({ key, title, description, icon: Icon }) => <Link className="system-settings-card" to={`/settings/${key}`} key={key}>
          <span className="system-settings-card-icon"><Icon aria-hidden="true" /></span>
          <span><b>{title}</b><small>{description}</small></span>
        </Link>)}
      </div>
    </div>;
  }

  const selected = sections.find(item => item.key === section);
  if (!selected) return <div><SettingsPageHeading title="System Settings" /><section className="panel"><div className="empty">Settings section not found.</div></section></div>;

  const content = {
    'general-settings': <GeneralSettings />,
    'security-user-management': <SecurityUserManagement />,
    'roles-permissions': <RolesPermissions />,
    'department-management': <DepartmentManagement />,
    'system-licence-subscription': <LicenceSubscription />,
    'company-preferences': <CompanyPreferences />,
    'notification-settings': <NotificationSettings />,
    'backup-restore': <BackupPanel moduleId="settings-backup-restore" />,
    'audit-logs': <ActivityLog title="Audit Logs" moduleId="settings-audit-logs" />,
    'system-information': <SystemInformation />
  }[section];

  if (section === 'backup-restore' || section === 'audit-logs' || section === 'company-preferences') return content;
  return <div className="settings-page"><SettingsPageHeading title={selected.title} />{content}</div>;
}

function GeneralSettings() {
  const [form, setForm] = useState({});
  const [branches, setBranches] = useState([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const session = getSession();
  const canEdit = session?.permissions?.['settings-general-settings']?.edit === true
    || hasPermission(session?.username, 'settings-general-settings', 'edit');
  useEffect(() => {
    let active = true;
    getCompanySetting('general')
      .then(result => {
        if (!active) return;
        const company=result.company||{};
        const general=result.generalSettings||{};
        const preferences=result.preferences||{};
        setBranches(result.branches||[]);
        setForm({
          companyName:company.company_name||'',
          legalName:company.legal_name||'',
          registrationNumber:company.registration_number||'',
          tinNumber:company.tin_number||'',
          businessType:company.business_type||'',
          industry:company.industry||'',
          email:company.email||'',
          phone:company.phone||'',
          website:company.website||'',
          logoUrl:company.logo_url||'',
          country:company.country||'',
          region:company.region||'',
          city:company.city||'',
          address:company.address||'',
          displayName:general.display_name||company.company_name||'',
          supportEmail:general.support_email||company.email||'',
          supportPhone:general.support_phone||company.phone||'',
          dateFormat:general.date_format||'YYYY-MM-DD',
          timeFormat:general.time_format||'24H',
          timezone:general.timezone||'Africa/Addis_Ababa',
          defaultLanguage:preferences.default_language||'en',
          defaultCurrency:preferences.default_currency||'ETB',
          decimalPlaces:preferences.decimal_places??2,
          thousandSeparator:preferences.thousand_separator||',',
          decimalSeparator:preferences.decimal_separator||'.',
          fiscalYearStartMonth:preferences.fiscal_year_start_month||1,
          negativeStockAllowed:preferences.negative_stock_allowed??false,
          defaultBranchId:preferences.default_branch_id||''
        });
      })
      .catch(error => {
        if (active) setMessage(error.message || 'Could not load company settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);
  const save = async event => {
    event.preventDefault();
    if (!canEdit) { setMessage('You do not have Edit permission for General Settings.'); return; }
    if (!form.companyName?.trim()) { setMessage('Company / Organization Name is required.'); return; }
    setSaving(true);
    try {
      await updateCompanySetting('general', {...form, companyName:form.companyName.trim(), defaultBranchId:form.defaultBranchId||null});
      const data = getData();
      saveData({ ...data, company: { ...data.company, name: form.companyName.trim(), branch: branches.find(branch=>branch.id===form.defaultBranchId)?.branch_name || data.company?.branch || '' } });
      logActivity('Company profile updated', 'System Settings', 'Update');
      setMessage('Company profile saved.');
    } catch (error) {
      setMessage(error.message || 'Company profile could not be saved.');
    } finally {
      setSaving(false);
    }
  };
  const set = (key,value) => setForm(current=>({...current,[key]:value}));
  return <section className="panel settings-section">
    <div className="panel-head"><div><h2>Company profile</h2><p>Organization details shown throughout NEXORA.</p></div></div>
    <form className="form-grid" onSubmit={save}>
      <label>Company / Organization Name<input required value={form.companyName||''} onChange={event=>set('companyName',event.target.value)} /></label>
      <label>Legal name<input value={form.legalName||''} onChange={event=>set('legalName',event.target.value)} /></label>
      <label>Registration number<input value={form.registrationNumber||''} onChange={event=>set('registrationNumber',event.target.value)} /></label>
      <label>Tax Identification Number<input value={form.tinNumber||''} onChange={event=>set('tinNumber',event.target.value)} /></label>
      <label>Business type<input value={form.businessType||''} onChange={event=>set('businessType',event.target.value)} /></label>
      <label>Industry<input value={form.industry||''} onChange={event=>set('industry',event.target.value)} /></label>
      <label>Phone<input type="tel" value={form.phone||''} onChange={event=>set('phone',event.target.value)} /></label>
      <label>Email<input type="email" value={form.email||''} onChange={event=>set('email',event.target.value)} /></label>
      <label>Website<input type="url" value={form.website||''} onChange={event=>set('website',event.target.value)} /></label>
      <label>Logo URL<input type="url" value={form.logoUrl||''} onChange={event=>set('logoUrl',event.target.value)} /></label>
      <label>Upload logo (PNG/JPEG/WebP, up to 512 KB)<input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={!canEdit || uploadingLogo}
        onChange={async event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
            setMessage('Choose a PNG, JPEG, or WebP image.');
            return;
          }
          if (file.size > 512 * 1024) {
            setMessage('Logo images must be 512 KB or smaller.');
            return;
          }
          const reader = new FileReader();
          reader.onload = async () => {
            if (typeof reader.result !== 'string') {
              setMessage('The selected logo could not be read.');
              return;
            }
            setUploadingLogo(true);
            try {
              const result = await uploadCompanyLogo(reader.result);
              set('logoUrl', result.logoUrl);
              setMessage('Logo uploaded and saved to the company database.');
            } catch (error) {
              setMessage(error.message || 'Logo upload could not be completed.');
            } finally {
              setUploadingLogo(false);
            }
          };
          reader.onerror = () => setMessage('The selected logo could not be read.');
          reader.readAsDataURL(file);
        }}
      /></label>
      {uploadingLogo && <div className="settings-wide-field">Uploading logo…</div>}
      {form.logoUrl && <div className="settings-wide-field"><img src={form.logoUrl} alt="Company logo preview" style={{maxHeight:'96px',maxWidth:'240px',objectFit:'contain'}} /></div>}
      <label>Country<input value={form.country||''} onChange={event=>set('country',event.target.value)} /></label>
      <label>Region<input value={form.region||''} onChange={event=>set('region',event.target.value)} /></label>
      <label>City<input value={form.city||''} onChange={event=>set('city',event.target.value)} /></label>
      <label className="settings-wide-field">Address<textarea value={form.address||''} onChange={event=>set('address',event.target.value)} /></label>
      <label>Display name<input value={form.displayName||''} onChange={event=>set('displayName',event.target.value)} /></label>
      <label>Support email<input type="email" value={form.supportEmail||''} onChange={event=>set('supportEmail',event.target.value)} /></label>
      <label>Support phone<input value={form.supportPhone||''} onChange={event=>set('supportPhone',event.target.value)} /></label>
      <label>Date format<select value={form.dateFormat||'YYYY-MM-DD'} onChange={event=>set('dateFormat',event.target.value)}><option>YYYY-MM-DD</option><option>DD/MM/YYYY</option><option>MM/DD/YYYY</option></select></label>
      <label>Time format<select value={form.timeFormat||'24H'} onChange={event=>set('timeFormat',event.target.value)}><option>24H</option><option>12H</option></select></label>
      <label>Timezone<input value={form.timezone||''} onChange={event=>set('timezone',event.target.value)} /></label>
      <label>Language<select value={form.defaultLanguage||'en'} onChange={event=>set('defaultLanguage',event.target.value)}><option value="en">English</option><option value="am">Amharic</option></select></label>
      <label>Currency<input value={form.defaultCurrency||''} onChange={event=>set('defaultCurrency',event.target.value.toUpperCase())} /></label>
      <label>Decimal places<input type="number" min="0" max="6" value={form.decimalPlaces??2} onChange={event=>set('decimalPlaces',Number(event.target.value))} /></label>
      <label>Thousand separator<input value={form.thousandSeparator||''} onChange={event=>set('thousandSeparator',event.target.value)} /></label>
      <label>Decimal separator<input value={form.decimalSeparator||''} onChange={event=>set('decimalSeparator',event.target.value)} /></label>
      <label>Fiscal year start month<input type="number" min="1" max="12" value={form.fiscalYearStartMonth||1} onChange={event=>set('fiscalYearStartMonth',Number(event.target.value))} /></label>
      <label>Default branch<select value={form.defaultBranchId||''} onChange={event=>set('defaultBranchId',event.target.value)}><option value="">No default branch</option>{branches.map(branch=><option key={branch.id} value={branch.id}>{branch.branch_name}</option>)}</select></label>
      <label>Allow negative stock<select value={String(form.negativeStockAllowed??false)} onChange={event=>set('negativeStockAllowed',event.target.value==='true')}><option value="false">No</option><option value="true">Yes</option></select></label>
      {message && <div className={message.includes('saved') ? 'success-banner' : 'error-banner'} role="status">{message}</div>}
      <div className="form-actions"><button className="primary" disabled={!canEdit || loading || saving}>{loading ? 'Loading...' : saving ? 'Saving...' : 'Save General Settings'}</button></div>
    </form>
  </section>;
}

function SecurityUserManagement() {
  const data = getData();
  const [policy, setPolicy] = useState(() => ({
    minLength: 12,
    requireUppercase: true,
    requireNumber: true,
    requireSymbol: true
  }));
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const canEditPolicy = hasPermission(getSession()?.username, 'settings-security-user-management', 'edit');
  useEffect(() => {
    let active = true;
    getCompanySetting('security')
      .then(result => {
        if (!active || !result.policy) return;
        setPolicy({
          minLength: result.policy.minimum_password_length,
          requireUppercase: result.policy.require_uppercase,
          requireNumber: result.policy.require_number,
          requireSymbol: result.policy.require_special_character
        });
      })
      .catch(error => { if (active) setMessage(error.message || 'Could not load security settings.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const save = async event => {
    event.preventDefault();
    if (!canEditPolicy) { setMessage('You do not have Edit permission for the password policy.'); return; }
    try {
      await updateCompanySetting('security', {
        minimumPasswordLength: Number(policy.minLength),
        requireUppercase: !!policy.requireUppercase,
        requireLowercase: true,
        requireNumber: !!policy.requireNumber,
        requireSpecialCharacter: !!policy.requireSymbol
      });
      persistSettings({ passwordPolicy: getPasswordPolicy({ passwordPolicy: policy }) });
      logActivity('Password policy updated', 'System Settings', 'Update');
      setMessage('Password policy saved. Existing passwords are checked when users change them.');
    } catch (error) {
      setMessage(error.message || 'Password policy could not be saved.');
    }
  };
  return <div className="settings-section-stack">
    <PasswordManagementPanel />
    <UserManagementPanel />
    <section className="panel settings-section">
      <div className="panel-head"><div><h2>Password policy</h2><p>These requirements apply when a new account is created or a password is changed.</p></div></div>
      <form className="form-grid" onSubmit={save}>
        <label>Minimum password length<input type="number" min="8" max="64" value={policy.minLength} onChange={event => setPolicy({ ...policy, minLength: event.target.value })} /></label>
        <div className="settings-checkboxes settings-checkboxes-column">
          {[['requireUppercase', 'Require an uppercase letter'], ['requireNumber', 'Require a number'], ['requireSymbol', 'Require a symbol']].map(([key, label]) => <label key={key}><input type="checkbox" checked={!!policy[key]} onChange={event => setPolicy({ ...policy, [key]: event.target.checked })} />{label}</label>)}
        </div>
        {message && <div className="success-banner" role="status">{message}</div>}
        <div className="form-actions"><button className="primary" disabled={!canEditPolicy || loading}>{loading ? 'Loading...' : 'Save Password Policy'}</button></div>
      </form>
      <p className="settings-help">For your own account, use the <Link to="/security">Change Password</Link> screen.</p>
    </section>
  </div>;
}

function RolesPermissions() {
  return <RolesPermissionsPanel />;
}

function DepartmentManagement() {
  return <DepartmentManagementPanel />;
}

function LicenceSubscription() {
  return <section className="panel settings-section">
    <div className="panel-head"><div><h2>System licence</h2><p>Licence status for this NEXORA installation.</p></div></div>
    <div className="system-license-status"><span className="status">Local demonstration instance</span><p>Online licence validation and subscription management are not connected in this installation. No licence or subscription data was changed.</p></div>
  </section>;
}

function NotificationSettings() {
  const settings = getData().settings || {};
  const [preferences, setPreferences] = useState({
    lowStock: settings.notificationSettings?.lowStock !== false,
    expiry: settings.notificationSettings?.expiry !== false,
    pendingTasks: settings.notificationSettings?.pendingTasks !== false
  });
  const [message, setMessage] = useState('');
  const canEdit = hasPermission(getSession()?.username, 'settings-notification-settings', 'edit');
  const save = event => {
    event.preventDefault();
    if (!canEdit) { setMessage('You do not have Edit permission for Notification Settings.'); return; }
    persistSettings({ notificationSettings: preferences });
    logActivity('Notification settings updated', 'System Settings', 'Update');
    setMessage('Notification settings saved.');
  };
  return <section className="panel settings-section">
    <div className="panel-head"><div><h2>Operational alerts</h2><p>Choose which alerts are included when application notifications refresh.</p></div></div>
    <form onSubmit={save}>
      <div className="settings-checkboxes settings-checkboxes-column">
        {[['lowStock', 'Minimum stock alerts'], ['expiry', 'Item expiry alerts'], ['pendingTasks', 'Pending task alerts']].map(([key, label]) => <label key={key}><input type="checkbox" checked={preferences[key]} onChange={event => setPreferences({ ...preferences, [key]: event.target.checked })} />{label}</label>)}
      </div>
      {message && <div className="success-banner" role="status">{message}</div>}
      <div className="form-actions"><button className="primary" disabled={!canEdit}>Save Notification Settings</button></div>
    </form>
  </section>;
}

function SystemInformation() {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [browserStorage, setBrowserStorage] = useState('Calculating...');

  const loadInfo = async () => {
    setLoading(true);
    setError('');
    try {
      const [result, publicHealth] = await Promise.all([
        getCompanySystemInformation(),
        getSystemHealth()
      ]);
      if (publicHealth?.data) {
        result.health = {
          ...result.health,
          api: publicHealth.data.api,
          database: publicHealth.data.database,
          auth: publicHealth.data.auth,
          checkedAt: publicHealth.data.checkedAt
        };
      }
      setInfo(result);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load system information from the backend.');
    } finally {
      setLoading(false);
    }
    try {
      if (navigator.storage?.estimate) {
        const estimate = await navigator.storage.estimate();
        setBrowserStorage(`${((estimate.usage || 0) / 1024).toFixed(1)} KB (estimated browser storage)`);
      } else {
        setBrowserStorage('Not available');
      }
    } catch {
      setBrowserStorage('Not available');
    }
  };

  useEffect(() => {
    loadInfo();
  }, []);

  const healthBadge = status => (
    <span style={{
      fontWeight: 600,
      color: ['AVAILABLE', 'CONNECTED'].includes(status) ? '#15803d' : '#b91c1c'
    }}>{status || 'UNAVAILABLE'}</span>
  );

  return <section className="panel settings-section">
    <div className="panel-head">
      <div>
        <h2>System Information</h2>
        <p>Live application, backend health, PostgreSQL connection, and authenticated company statistics.</p>
      </div>
      <button type="button" className="primary" disabled={loading} onClick={loadInfo}>
        {loading ? 'Refreshing...' : 'Refresh'}
      </button>
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}
    {loading && !info ? <div className="page-loading" role="status">Loading live system information...</div> : <>
      <h3>Application & Health</h3>
      <dl className="system-information-list" style={{ marginBottom: '1rem' }}>
        <div><dt>Application</dt><dd>{info?.application?.name || 'NEXORA'}</dd></div>
        <div><dt>Version</dt><dd>{info?.application?.version || '1.0.0'}</dd></div>
        <div><dt>Runtime Environment</dt><dd>{info?.application?.environment || 'Unknown'}</dd></div>
        <div><dt>Frontend</dt><dd>{healthBadge('AVAILABLE')}</dd></div>
        <div><dt>Backend API</dt><dd>{healthBadge(info?.health?.api)}</dd></div>
        <div><dt>PostgreSQL</dt><dd>{healthBadge(info?.health?.database)}</dd></div>
        <div><dt>Authentication Service</dt><dd>{healthBadge(info?.health?.auth)}</dd></div>
        <div><dt>Last Health Check</dt><dd>{info?.health?.checkedAt ? new Date(info.health.checkedAt).toLocaleString() : '—'}</dd></div>
      </dl>

      <h3>Company Information</h3>
      <dl className="system-information-list" style={{ marginBottom: '1rem' }}>
        <div><dt>Company Name</dt><dd>{info?.company?.company_name || '—'}</dd></div>
        <div><dt>Company Code</dt><dd>{info?.company?.company_code || '—'}</dd></div>
        <div><dt>Status</dt><dd>{info?.company?.status || '—'}</dd></div>
        <div><dt>Subscription</dt><dd>{info?.company ? `${info.company.subscription_plan} (${info.company.subscription_status})` : '—'}</dd></div>
        <div><dt>Branches</dt><dd>{info?.organization?.branches ?? '—'}</dd></div>
        <div><dt>Departments</dt><dd>{info?.organization?.departments ?? '—'}</dd></div>
        <div><dt>Roles</dt><dd>{info?.organization?.roles ?? '—'}</dd></div>
      </dl>

      <h3>Employee & Account Statistics</h3>
      <dl className="system-information-list" style={{ marginBottom: '1rem' }}>
        <div><dt>Total Employee Records</dt><dd>{info?.employees?.total ?? '—'}</dd></div>
        <div><dt>Active Employees</dt><dd>{info?.employees?.active ?? '—'}</dd></div>
        <div><dt>Inactive Employees</dt><dd>{info?.employees?.inactive ?? '—'}</dd></div>
        <div><dt>Employees with Login Accounts</dt><dd>{info?.employees?.withLoginAccounts ?? '—'}</dd></div>
        <div><dt>Employees without Login Accounts</dt><dd>{info?.employees?.withoutLoginAccounts ?? '—'}</dd></div>
        <div><dt>Total User Memberships</dt><dd>{info?.memberships?.total ?? '—'}</dd></div>
        <div><dt>Active User Memberships</dt><dd>{info?.memberships?.active ?? '—'}</dd></div>
        <div><dt>Inactive User Memberships</dt><dd>{info?.memberships?.inactive ?? '—'}</dd></div>
      </dl>

      <h3>Browser & Storage Information</h3>
      <dl className="system-information-list">
        <div><dt>Browser Language</dt><dd>{navigator.language || 'Unknown'}</dd></div>
        <div><dt>Estimated Browser Storage</dt><dd>{browserStorage}</dd></div>
      </dl>
    </>}
  </section>;
}

import React, { useEffect, useRef, useState } from 'react';
import {
  ACCESS_CONTROL_EVENT, accessControlCategories, createPermissionMatrix,
  getAccessControl, getData, getDepartments, getSession,
  hasPermission, logActivity, normalizeAccessControl, permissionActions, permissionModules, saveAccessControl,
  saveData
} from '../services/storage';
import {
  createManagedUser, getManagedUserOptions, getManagedUserPasswordHistory, getManagedUsers, requestManagedUserPasswordReset,
  updateManagedUser,
  revokeManagedUserSessions, getCompanyRoles, getCompanyPermissions,
  createCompanyRole, updateCompanyRolePermissions, getCompanyBranches, getCompanyDepartments,
  createCompanyBranch, updateCompanyBranch, createCompanyDepartment, updateCompanyDepartment,
  restoreSession, seedCompanyStarterRoles
} from '../services/authApi';

const usernameKey = username => String(username || '').trim().toLowerCase();
const employeeKey = employee => String(employee.id || employee.code || employee.username || '');

function useAccessData() {
  const [data, setData] = useState(() => getData());
  const [access, setAccess] = useState(() => getAccessControl());
  useEffect(() => {
    const refresh = event => {
      if (event.type === 'storage' && event.key && event.key !== 'nexora_data') return;
      const current = getData();
      setData(current);
      setAccess(getAccessControl(current));
    };
    window.addEventListener(ACCESS_CONTROL_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(ACCESS_CONTROL_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  return { data, access, refresh: () => { const current = getData(); setData(current); setAccess(getAccessControl(current)); } };
}

function PermissionMatrix({ matrix, onChange, overrides = false, label = 'Permissions', readOnly = false }) {
  const update = (moduleId, actionId, value) => {
    const next = { ...matrix, [moduleId]: { ...(matrix[moduleId] || {}) } };
    if (value === null) delete next[moduleId][actionId];
    else next[moduleId][actionId] = value;
    if (!Object.keys(next[moduleId]).length) delete next[moduleId];
    onChange(next);
  };
  const setAll = value => onChange(Object.fromEntries(permissionModules.map(module => [
    module.id, Object.fromEntries(permissionActions.map(action => [action.id, value]))
  ])));
  return <div className="access-permission-matrix" aria-label={label}>
    <div className="access-matrix-tools">
      <button type="button" disabled={readOnly} onClick={() => setAll(true)}>Select All</button>
      <button type="button" disabled={readOnly} onClick={() => setAll(false)}>Deselect All</button>
    </div>
    {accessControlCategories.map(category => {
      const categoryModules = category.modules
        .map(([id]) => permissionModules.find(module => module.id === id))
        .filter(Boolean);
      if (!categoryModules.length) return null;
      return <details key={category.id} className="access-matrix-category">
        <summary>{category.title}<span>{categoryModules.length} modules</span></summary>
        <div className="table-wrap access-matrix-scroll">
          <table>
            <thead><tr><th>Module</th>{permissionActions.map(action => <th key={action.id}>{action.label}</th>)}</tr></thead>
            <tbody>{categoryModules.map(module => <tr key={module.id}>
              <th scope="row">{module.name}</th>
              {permissionActions.map(action => {
                const value = matrix[module.id]?.[action.id];
                return <td key={action.id}>
                  {overrides
                    ? <select disabled={readOnly} aria-label={`${module.name} ${action.label} override`} value={typeof value === 'boolean' ? String(value) : ''} onChange={event => update(module.id, action.id, event.target.value === '' ? null : event.target.value === 'true')}>
                      <option value="">Use role / department</option><option value="true">Allow</option><option value="false">Deny</option>
                    </select>
                    : <input type="checkbox" disabled={readOnly} aria-label={`${module.name} ${action.label}`} checked={value === true} onChange={event => update(module.id, action.id, event.target.checked)} />}
                </td>;
              })}
            </tr>)}</tbody>
          </table>
        </div>
      </details>;
    })}
  </div>;
}

function RoleChoices({ roles, selected, onChange }) {
  const toggle = id => onChange(selected.includes(id) ? selected.filter(roleId => roleId !== id) : [...selected, id]);
  return <div className="access-role-choices">
    {roles.map(role => <label key={role.id}><input type="checkbox" checked={selected.includes(role.id)} onChange={() => toggle(role.id)} />{role.name}</label>)}
  </div>;
}

export function UserManagementPanel() {
  const session = getSession();
  const flatPermissions = session?.flatPermissions || [];
  const modulePermissions = session?.permissions?.['settings-security-user-management'] || {};
  const canView = modulePermissions.view === true
    || flatPermissions.some(permission => ['users.read','settings.users.read','settings.users.view'].includes(permission));
  const canCreate = modulePermissions.create === true
    || flatPermissions.some(permission => ['users.create','settings.users.create','settings.security-user-management.create'].includes(permission));
  const canEdit = modulePermissions.edit === true || modulePermissions.manage === true
    || flatPermissions.some(permission => ['users.update','users.edit','users.manage','settings.users.update','settings.users.edit','settings.users.manage'].includes(permission));
  const canAssignRoles = session?.permissions?.['settings-roles-permissions']?.manage === true
    || flatPermissions.some(permission => ['roles.manage','settings.roles.manage','settings.roles-permissions.manage'].includes(permission));
  const [users, setUsers] = useState([]);
  const [options, setOptions] = useState({ branches: [], departments: [], roles: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState({});
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('success');
  const notify = (text, type = 'success') => { setMessage(text); setMessageType(type); };

  useEffect(() => {
    if (!canView) { setLoading(false); return undefined; }
    let active = true;
    setLoading(true);
    Promise.all([getManagedUsers(), getManagedUserOptions()])
      .then(([userResult, userOptions]) => {
        if (!active) return;
        setUsers(userResult.items || []);
        setOptions({
          branches: userOptions.branches || [],
          departments: userOptions.departments || [],
          roles: userOptions.roles || []
        });
        setMessage('');
      })
      .catch(error => {
        if (active) notify(error.message || 'Company user profiles could not be loaded.', 'error');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canView, revision]);

  const beginEdit = user => {
    setMessage('');
    setEditingUser(user || null);
    setForm(user ? {
      username: user.username || '',
      email: user.email || '',
      fullName: user.fullName || '',
      phone: user.phone || '',
      jobTitle: user.jobTitle || '',
      employeeCode: user.employeeCode || '',
      departmentId: user.departmentId || '',
      branchId: user.branchId || '',
      roleIds: user.roleIds || [],
      status: user.membershipStatus || 'ACTIVE',
      password: ''
    } : {
      username: '',
      email: '',
      fullName: '',
      phone: '',
      jobTitle: '',
      employeeCode: '',
      departmentId: '',
      branchId: '',
      roleIds: [],
      status: 'ACTIVE',
      password: ''
    });
    setEditing(true);
  };

  const saveUser = async event => {
    event.preventDefault();
    if (editingUser ? !canEdit : !canCreate) { notify('You do not have permission to change company users.', 'error'); return; }
    if (!form.fullName.trim()) { notify('Enter the user’s full name.', 'error'); return; }
    if (!editingUser && (!canAssignRoles || !form.roleIds.length)) { notify('Assign at least one active company role to the new user.', 'error'); return; }
    if (canAssignRoles && !form.roleIds.length) { notify('A user must keep at least one role.', 'error'); return; }
    setBusy(true);
    setMessage('');
    try {
      if (editingUser) {
        const updates = {
          fullName: form.fullName.trim(),
          phone: form.phone || null,
          jobTitle: form.jobTitle || null,
          departmentId: form.departmentId || null,
          branchId: form.branchId || null,
          status: form.status
        };
        if (canAssignRoles) updates.roleIds = form.roleIds;
        await updateManagedUser(editingUser.id, updates);
        notify('Company user profile updated in the database.');
      } else {
        await createManagedUser({
          username: form.username.trim(),
          email: form.email.trim(),
          fullName: form.fullName.trim(),
          phone: form.phone.trim() || undefined,
          password: form.password,
          employeeCode: form.employeeCode.trim() || undefined,
          jobTitle: form.jobTitle.trim() || undefined,
          departmentId: form.departmentId || null,
          branchId: form.branchId || null,
          roleIds: form.roleIds
        });
        notify('Company sign-in account created and assigned to its company role.');
      }
      setEditing(false);
      setRevision(value => value + 1);
    } catch (error) {
      notify(error.message || 'Company user could not be saved.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const visibleUsers = users.filter(user => {
    const text = `${user.username} ${user.fullName} ${user.email} ${user.employeeCode}`.toLowerCase();
    const matchesSearch = !search || text.includes(search.toLowerCase());
    const matchesStatus = !statusFilter || (statusFilter === 'Active' ? user.isActive : !user.isActive);
    return matchesSearch && matchesStatus;
  });

  if (!canView) return <section className="panel settings-section"><div className="empty">Your role does not have permission to view company users.</div></section>;

  return <div className="access-management">
    <section className="panel settings-section">
      <div className="panel-head"><div><h2>Company users and access</h2><p>Manage real company sign-in accounts, memberships, departments, branches, and role assignments stored by the server.</p></div><button className="primary" type="button" disabled={!canCreate||!canAssignRoles} onClick={() => beginEdit(null)}>Create User</button></div>
      <div className="filter-bar access-filters">
        <input aria-label="Search users" placeholder="Search username, name, email, or employee code" value={search} onChange={event => setSearch(event.target.value)} />
        <select aria-label="Filter users by status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="">All statuses</option><option>Active</option><option>Inactive</option></select>
      </div>
      {message && <div className={`${messageType}-banner`} role="status">{message}</div>}
      {loading?<div className="page-loading" role="status">Loading company user profiles...</div>:<div className="table-wrap"><table><thead><tr><th>User</th><th>Department</th><th>Branch</th><th>Roles</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        {visibleUsers.map(user=><tr key={user.id}>
          <td><b>{user.fullName || user.username}</b><small className="access-secondary">{user.username} · {user.email || 'No email'}</small></td>
          <td>{user.department||'—'}</td><td>{user.branch||'—'}</td><td>{user.roleNames.join(', ')||'No role assigned'}</td>
          <td>{user.status}</td><td className="access-row-actions"><button type="button" disabled={!canEdit} onClick={()=>beginEdit(user)}>Edit profile and roles</button></td>
        </tr>)}
      </tbody></table>{!visibleUsers.length&&<div className="empty">{search?'No company users match this search.':'No backend company users are available.'}</div>}</div>}
      {!canAssignRoles&&<p className="settings-help">Role assignment requires the Roles & Permissions manage grant. Local browser profiles are not used.</p>}
    </section>

    {editing && <div className="modal-backdrop"><form className="modal access-management-modal" autoComplete="off" onSubmit={saveUser}>
      <div className="modal-head"><h2>{editingUser ? 'Edit Company User' : 'Create Company User'}</h2><button type="button" onClick={() => setEditing(false)}>×</button></div>
      {messageType === 'error' && message && <div className="error-banner" role="alert">{message}</div>}
      <div className="form-grid">
        <label>Username<input required autoComplete="off" value={form.username} disabled={!!editingUser} onChange={event=>setForm(current=>({...current,username:event.target.value}))}/></label>
        <label>Email<input required type="email" autoComplete="off" value={form.email} disabled={!!editingUser} onChange={event=>setForm(current=>({...current,email:event.target.value}))}/></label>
        <label>Full name<input required autoComplete="off" value={form.fullName} onChange={event=>setForm(current=>({...current,fullName:event.target.value}))}/></label>
        {!editingUser&&<label>Temporary password<input required type="password" minLength={12} autoComplete="new-password" value={form.password} onChange={event=>setForm(current=>({...current,password:event.target.value}))}/></label>}
        <label>Phone<input autoComplete="off" value={form.phone} onChange={event=>setForm(current=>({...current,phone:event.target.value}))}/></label>
        <label>Employee code<input value={form.employeeCode} disabled={!!editingUser} onChange={event=>setForm(current=>({...current,employeeCode:event.target.value}))}/></label>
        <label>Job title<input value={form.jobTitle} onChange={event=>setForm(current=>({...current,jobTitle:event.target.value}))}/></label>
        <label>Department<select value={form.departmentId} onChange={event=>setForm(current=>({...current,departmentId:event.target.value}))}><option value="">{options.departments.length ? 'No department' : 'No departments available. Please create a department in Department Management.'}</option>{options.departments.map(item=><option key={item.id} value={item.id} disabled={item.status !== 'ACTIVE' && item.id !== form.departmentId}>{item.department_name}{item.status !== 'ACTIVE' ? ' (Inactive)' : ''}</option>)}</select></label>
        <label>Branch<select value={form.branchId} onChange={event=>setForm(current=>({...current,branchId:event.target.value}))}><option value="">{options.branches.length ? 'No branch' : 'No branches available. Please create a branch in Branch Management.'}</option>{options.branches.map(item=><option key={item.id} value={item.id} disabled={item.status !== 'ACTIVE' && item.id !== form.branchId}>{item.branch_name}{item.status !== 'ACTIVE' ? ' (Inactive)' : ''}</option>)}</select></label>
        <label>Status<select value={form.status} onChange={event=>setForm(current=>({...current,status:event.target.value}))}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="SUSPENDED">Suspended</option></select></label>
      </div>
      <fieldset disabled={!canAssignRoles}>
        <legend>Assigned company roles</legend>
        <div className="access-role-choices">
          {options.roles.map(role => {
            const checked = form.roleIds.includes(role.id);
            const inactive = role.status !== 'ACTIVE';
            return <label key={role.id}>
              <input
                type="checkbox"
                checked={checked}
                disabled={!checked && inactive}
                onChange={() => setForm(current => ({
                  ...current,
                  roleIds: checked
                    ? current.roleIds.filter(id => id !== role.id)
                    : [...current.roleIds, role.id]
                }))}
              />
              {role.role_name}{inactive ? ' (Inactive)' : ''}
            </label>;
          })}
        </div>
        {!options.roles.length && <p className="settings-help">No company roles exist. Create roles in Roles and Permissions first.</p>}
      </fieldset>
      <p className="settings-help">{editingUser?'Changing roles requires Roles & Permissions manage access.':'New users require a unique email/username, a strong temporary password, and at least one active company role.'}</p>
      <div className="form-actions"><button type="button" disabled={busy} onClick={()=>setEditing(false)}>Cancel</button><button className="primary" disabled={busy||(!editingUser&&(!canCreate||!canAssignRoles))}>{busy?'Saving...':'Save User'}</button></div>
    </form></div>}
  </div>;
}

export function PasswordManagementPanel() {
  const session = getSession();
  const flatPermissions = session?.flatPermissions || [];
  const canView = session?.permissions?.['settings-security-user-management']?.view === true
    || flatPermissions.some(permission => ['users.read','settings.users.read','settings.users.view','settings.security-user-management.read','settings.security-user-management.view'].includes(permission));
  const canManage = session?.permissions?.['settings-security-user-management']?.manage === true
    || flatPermissions.some(permission => ['users.update','users.edit','users.manage','settings.users.update','settings.users.edit','settings.users.manage','settings.security-user-management.update','settings.security-user-management.edit','settings.security-user-management.manage'].includes(permission));
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [searchDraft, setSearchDraft] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyUser, setBusyUser] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [historyFor, setHistoryFor] = useState(null);
  const [history, setHistory] = useState([]);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!canView) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    getManagedUsers({ search, status, pageSize: 50 })
      .then(result => { if (active) setUsers(result.items || []); })
      .catch(loadError => { if (active) setError(loadError.message || 'Could not load company users.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canView, search, status, revision]);

  const runSearch = event => {
    event.preventDefault();
    setSearch(searchDraft.trim());
  };

  const sendReset = async user => {
    if (!window.confirm(`Send secure password recovery instructions to ${user.fullName || user.username}?`)) return;
    setBusyUser(user.id);
    setError('');
    setNotice('');
    try {
      await requestManagedUserPasswordReset(user.id);
      setNotice('If this user has a registered email, password recovery instructions have been sent.');
      setRevision(value => value + 1);
    } catch (requestError) {
      setError(requestError.message || 'Password recovery could not be initiated.');
    } finally {
      setBusyUser('');
    }
  };

  const showHistory = async user => {
    setBusyUser(user.id);
    setError('');
    try {
      const result = await getManagedUserPasswordHistory(user.id);
      setHistory(result.items || []);
      setHistoryFor(user);
    } catch (historyError) {
      setError(historyError.message || 'Password reset history could not be loaded.');
    } finally {
      setBusyUser('');
    }
  };

  const revokeSessions = async user => {
    const isCurrentUser = user.id === session?.id;
    const confirmation = isCurrentUser
      ? `Revoke all active sessions for your account? You will be signed out and need to sign in again.`
      : `Revoke all active sessions for ${user.fullName || user.username}? They will need to sign in again.`;
    if (!window.confirm(confirmation)) return;
    setBusyUser(user.id);
    setError('');
    setNotice('');
    try {
      const result = await revokeManagedUserSessions(user.id);
      setNotice(`${result.revokedSessions} active session${result.revokedSessions === 1 ? '' : 's'} revoked.${isCurrentUser ? ' Redirecting to sign in...' : ''}`);
      if(isCurrentUser)window.setTimeout(()=>window.location.replace('/login'),800);
    } catch (revokeError) {
      setError(revokeError.message || 'User sessions could not be revoked.');
    } finally {
      setBusyUser('');
    }
  };

  if (!canView) return null;

  return <section className="panel settings-section password-management-panel">
    <div className="panel-head"><div><h2>Backend user password security</h2><p>Manage actual company accounts authenticated by the NEXORA server, not browser-local demo users.</p></div></div>
    <form className="filter-bar" onSubmit={runSearch}>
      <input aria-label="Search backend users" placeholder="Search name, username, email, or employee code"
        value={searchDraft} onChange={event => setSearchDraft(event.target.value)} />
      <select aria-label="Filter backend users by status" value={status} onChange={event => setStatus(event.target.value)}>
        <option value="">All statuses</option><option>Active</option><option>Inactive</option>
      </select>
      <button type="submit">Search</button>
    </form>
    {notice && <div className="success-banner" role="status">{notice}</div>}
    {error && <div className="error-banner" role="alert">{error}</div>}
    {loading ? <div className="page-loading" role="status">Loading company users...</div> : <div className="table-wrap">
      <table><thead><tr><th>User</th><th>Status</th><th>Last login</th><th>Security actions</th></tr></thead>
        <tbody>{users.map(user => <tr key={user.id}>
          <td><b>{user.fullName || user.username}</b><small className="access-secondary">{user.username} · {user.email || 'No email'}{user.employeeCode ? ` · ${user.employeeCode}` : ''}</small></td>
          <td>{user.status}</td><td>{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : '—'}</td>
          <td className="access-row-actions">
            <button type="button" disabled={!canManage || busyUser === user.id || !user.isActive}
              onClick={() => sendReset(user)}>{busyUser === user.id ? 'Working...' : 'Send reset instructions'}</button>
            <button type="button" disabled={busyUser === user.id} onClick={() => showHistory(user)}>Reset history</button>
            <button type="button" disabled={!canManage || busyUser === user.id || !user.isActive}
              onClick={() => revokeSessions(user)}>Revoke sessions</button>
          </td>
        </tr>)}</tbody>
      </table>
      {!users.length && <div className="empty">{search ? 'No company users match this search.' : 'No backend company users are available.'}</div>}
    </div>}
    {!canManage && <p className="settings-help">Your role can view reset history but needs the <code>users.update</code> permission to send reset instructions or revoke sessions.</p>}
    {historyFor && <div className="modal-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) setHistoryFor(null);
    }}>
      <section className="modal access-management-modal" role="dialog" aria-modal="true" aria-labelledby="password-history-title">
        <div className="modal-head"><h2 id="password-history-title">Password reset history</h2>
          <button type="button" onClick={() => setHistoryFor(null)} aria-label="Close history">×</button></div>
        <p>{historyFor.fullName || historyFor.username} · {historyFor.username}</p>
        <div className="table-wrap"><table><thead><tr><th>Action</th><th>Result</th><th>Performed by</th><th>Date</th></tr></thead>
          <tbody>{history.map((item, index) => <tr key={`${item.action}-${item.createdAt}-${index}`}>
            <td>{item.action.replaceAll('_', ' ')}</td><td>{item.status}</td><td>{item.performedBy}</td>
            <td>{new Date(item.createdAt).toLocaleString()}</td>
          </tr>)}</tbody></table>
          {!history.length && <div className="empty">No password reset history is available.</div>}
        </div>
        <div className="form-actions"><button type="button" onClick={() => setHistoryFor(null)}>Close</button></div>
      </section>
    </div>}
  </section>;
}

export function RolesPermissionsPanel() {
  const session = getSession();
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [selectedPermissionIds, setSelectedPermissionIds] = useState([]);
  const [roleName, setRoleName] = useState('');
  const [description, setDescription] = useState('');
  const [newRoleName, setNewRoleName] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [savingPermissions, setSavingPermissions] = useState(false);
  const roleActionRef = useRef(false);
  const [roleAction, setRoleAction] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState({
    Dashboard: true, Sales: true, Inventory: true, 'Store Operations': false,
    Procurement: false, 'People Management': false, Reports: false,
    Administration: false, 'Security & System': false, Other: false
  });
  const canManage = session?.permissions?.['settings-roles-permissions']?.manage === true
    || session?.flatPermissions?.some(permission => ['roles.manage','settings.roles.manage','settings.roles-permissions.manage'].includes(permission));

  const GROUP_ORDER = [
    'Dashboard', 'Sales', 'Inventory', 'Store Operations', 'Procurement',
    'People Management', 'Reports', 'Administration', 'Security & System', 'Other'
  ];

  const resolvePermissionGroup = (moduleKey = '') => {
    const m = String(moduleKey).toLowerCase();
    if (m.includes('dashboard') && !m.includes('report')) return 'Dashboard';
    if (['cash-sales', 'credit-sales', 'sales-return', 'customer', 'sales'].some(k => m.includes(k))) return 'Sales';
    if (['item', 'product', 'stock-adjustment', 'stock-count', 'report-inventory-stock', 'inventory', 'service'].some(k => m.includes(k)) && !m.includes('consumption')) return 'Inventory';
    if (['store-request', 'store-issue', 'store-return', 'store-transfer', 'item-consumption', 'misc-store', 'store'].some(k => m.includes(k))) return 'Store Operations';
    if (['purchase-order', 'goods-receiving', 'supplier', 'procurement', 'purchase'].some(k => m.includes(k))) return 'Procurement';
    if (['employee', 'department', 'user', 'membership'].some(k => m.includes(k)) && !m.includes('report')) return 'People Management';
    if (m.includes('report')) return 'Reports';
    if (['roles', 'branch', 'general', 'preference', 'module', 'settings'].some(k => m.includes(k))) return 'Administration';
    if (['security', 'audit', 'backup', 'system', 'subscription'].some(k => m.includes(k))) return 'Security & System';
    return 'Other';
  };

  const load = async ({ showLoading = true } = {}) => {
    if (showLoading) setLoading(true);
    setError('');
    try {
      const [roleResult, permissionResult] = await Promise.all([getCompanyRoles(), getCompanyPermissions()]);
      const loadedRoles = roleResult.items || [];
      const loadedPermissions = permissionResult.items || [];
      const availableIds = new Set(loadedPermissions.map(permission => String(permission.id)));
      setRoles(loadedRoles);
      setPermissions(loadedPermissions);
      const selected = loadedRoles.find(role => role.id === selectedId) || loadedRoles[0];
      if (selected) {
        setSelectedId(selected.id);
        setRoleName(selected.role_name);
        setDescription(selected.description || '');
        setSelectedPermissionIds([...new Set((selected.permission_ids || []).map(String).filter(id => availableIds.has(id)))]);
      } else {
        setSelectedId('');
        setRoleName('');
        setDescription('');
        setSelectedPermissionIds([]);
      }
      return true;
    } catch (loadError) {
      setError(loadError.message || 'Roles and permissions could not be loaded.');
      return false;
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const role = roles.find(item => item.id === selectedId);
    if (!role) return;
    setRoleName(role.role_name);
    setDescription(role.description || '');
    const availableIds = new Set(permissions.map(permission => String(permission.id)));
    setSelectedPermissionIds([...new Set((role.permission_ids || []).map(String).filter(id => availableIds.has(id)))]);
  }, [selectedId, roles, permissions]);

  const allPermissionIds = [...new Set(permissions.map(permission => String(permission.id)))];
  const allPermissionIdSet = new Set(allPermissionIds);
  const selectedPermissionCount = selectedPermissionIds.filter(id => allPermissionIdSet.has(id)).length;

  const selectRole = event => {
    const nextRoleId = event.target.value;
    const nextRole = roles.find(role => role.id === nextRoleId);
    setSelectedId(nextRoleId);
    setError('');
    setMessage('');
    if (!nextRole) {
      setRoleName('');
      setDescription('');
      setSelectedPermissionIds([]);
      return;
    }
    setRoleName(nextRole.role_name);
    setDescription(nextRole.description || '');
    setSelectedPermissionIds([...new Set((nextRole.permission_ids || []).map(String).filter(id => allPermissionIdSet.has(id)))]);
  };

  const selectAllPermissions = () => {
    if (!window.confirm('Grant every permission to this role? This includes sensitive operations such as backup restoration, user management, and role management.')) return;
    setSelectedPermissionIds(allPermissionIds);
    setError('');
    setMessage('');
  };

  const deselectAllPermissions = () => {
    setSelectedPermissionIds([]);
    setError('');
    setMessage('');
  };

  const createRole = async event => {
    event.preventDefault();
    if (roleActionRef.current) return;
    roleActionRef.current = true;
    setRoleAction('create');
    setError('');
    setMessage('');
    const name = newRoleName.trim();
    if (!name) {
      setError('Enter a role name.');
      roleActionRef.current = false;
      setRoleAction('');
      return;
    }
    try {
      await createCompanyRole({ roleCode: name, roleName: name, description: 'Custom role' });
      setNewRoleName('');
      const loaded = await load();
      if (loaded) setMessage(`Role “${name}” created.`);
    } catch (createError) {
      setError(createError.message || 'Role could not be created.');
    } finally {
      roleActionRef.current = false;
      setRoleAction('');
    }
  };

  const savePermissions = async () => {
    const selectedRole = roles.find(role => role.id === selectedId);
    if (!selectedRole) {
      setError('Select a company role before saving permissions.');
      setMessage('');
      return;
    }
    if (savingPermissions) return;
    const permissionIds = [...new Set(selectedPermissionIds.map(String).filter(id => allPermissionIdSet.has(id)))];
    setSavingPermissions(true);
    setError('');
    setMessage('');
    try {
      await updateCompanyRolePermissions(selectedRole.id, permissionIds);
      if (!await load({ showLoading: false })) {
        setError('Permissions were saved, but the updated role permissions could not be refreshed.');
        return;
      }
      try {
        await restoreSession('COMPANY_USER');
      } catch (sessionError) {
        setError(`Permissions were saved, but the current session could not be refreshed: ${sessionError.message || 'unknown error'}`);
        return;
      }
      setMessage('Role permissions saved.');
    } catch (saveError) {
      setError(saveError.message || 'Role permissions could not be saved.');
    } finally {
      setSavingPermissions(false);
    }
  };

  const addStarterRoles = async () => {
    if (roleActionRef.current) return;
    roleActionRef.current = true;
    setRoleAction('seed');
    setError('');
    setMessage('');
    try {
      const result = await seedCompanyStarterRoles();
      const loaded = await load();
      if (!loaded) throw new Error('Starter roles were created, but the updated role list could not be reloaded.');
      setMessage(result.created
        ? `${result.created} database-backed starter role${result.created === 1 ? '' : 's'} added.`
        : 'All starter roles already exist in the company database.');
    } catch (seedError) {
      setError(seedError.message || 'Starter roles could not be added.');
    } finally {
      roleActionRef.current = false;
      setRoleAction('');
    }
  };

  return <div className="access-management">
    <section className="panel settings-section">
      <div className="panel-head"><div><h2>Roles and permissions</h2><p>Create company roles here and assign their permissions. Saved roles are automatically shared with User Management and backend access checks.</p></div></div>
      {loading ? <div className="page-loading">Loading roles...</div> : <>
        {error && <div className="error-banner" role="alert">{error}</div>}
        {message && <div className="success-banner" role="status">{message}</div>}
        <form className="filter-bar access-create-role" onSubmit={createRole}>
          <input aria-label="New role name" placeholder="Custom role name" value={newRoleName} disabled={Boolean(roleAction)} onChange={event=>setNewRoleName(event.target.value)} />
          <button className="primary" disabled={Boolean(roleAction)}>{roleAction === 'create' ? 'Creating...' : 'Create Role'}</button>
        </form>
        <div className="form-grid access-role-settings">
          <label>Select role<select value={selectedId} disabled={!roles.length || savingPermissions} onChange={selectRole}>{roles.map(role=><option value={role.id} key={role.id}>{role.role_name}{role.status !== 'ACTIVE' ? ' (Inactive)' : ''}</option>)}</select></label>
          <label>Role name<input value={roleName} readOnly /></label>
          <label>Description<input value={description} readOnly /></label>
        </div>
        {!roles.length && <div className="empty">No company roles are registered. Create a role or ask your platform administrator to add the starter roles.</div>}
        <div className="filter-bar" style={{ marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <input
            aria-label="Search permissions"
            placeholder="Search module, action, or permission key..."
            value={searchTerm}
            onChange={event => setSearchTerm(event.target.value)}
            style={{ minWidth: '220px', flex: 1 }}
          />
          <select aria-label="Filter by group" value={groupFilter} onChange={event => setGroupFilter(event.target.value)}>
            <option value="ALL">All groups</option>
            {GROUP_ORDER.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }}>
            <input type="checkbox" checked={selectedOnly} onChange={event => setSelectedOnly(event.target.checked)} />
            Selected only
          </label>
          <button type="button" onClick={() => { setSearchTerm(''); setGroupFilter('ALL'); setSelectedOnly(false); }}>Clear filters</button>
        </div>
        <div className="access-matrix-tools">
          <button type="button" disabled={!selectedId || savingPermissions} onClick={() => { if (window.confirm(`Grant all ${allPermissionIds.length} permissions to "${roleName}"?`)) selectAllPermissions(); }}>Select All</button>
          <button type="button" disabled={!selectedId || savingPermissions} onClick={deselectAllPermissions}>Deselect All</button>
          <span role="status">Selected permissions: {selectedPermissionCount} / {allPermissionIds.length}</span>
          <button type="button" className="primary" disabled={!selectedId || savingPermissions} onClick={savePermissions}>{savingPermissions ? 'Saving...' : 'Save Permissions'}</button>
        </div>
        {(() => {
          const term = searchTerm.trim().toLowerCase();
          const grouped = {};
          GROUP_ORDER.forEach(g => { grouped[g] = []; });
          permissions.forEach(p => {
            const g = resolvePermissionGroup(p.module_key);
            if (groupFilter !== 'ALL' && g !== groupFilter) return;
            if (selectedOnly && !selectedPermissionIds.includes(String(p.id))) return;
            if (term && !`${p.module_key} ${p.action_key} ${p.permission_key}`.toLowerCase().includes(term)) return;
            (grouped[g] ||= []).push(p);
          });
          const visibleGroups = GROUP_ORDER.filter(g => grouped[g].length > 0);
          if (!visibleGroups.length) return <div className="empty">No permissions match the current filters.</div>;
          return <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {visibleGroups.map(groupName => {
              const items = grouped[groupName];
              const itemIds = items.map(i => String(i.id));
              const selectedCount = itemIds.filter(id => selectedPermissionIds.includes(id)).length;
              const allSelected = selectedCount === itemIds.length && itemIds.length > 0;
              const someSelected = selectedCount > 0 && !allSelected;
              const isExpanded = Boolean(expandedGroups[groupName]) || Boolean(term);
              const byModule = {};
              items.forEach(item => { (byModule[item.module_key] ||= []).push(item); });
              return <div key={groupName} style={{ border: '1px solid #e2e8f0', borderRadius: '8px', background: '#fff', overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.65rem 1rem', background: '#f8fafc', gap: '0.75rem' }}>
                  <button
                    type="button"
                    onClick={() => setExpandedGroups(prev => ({ ...prev, [groupName]: !isExpanded }))}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, fontSize: '0.95rem', color: '#0f172a', padding: 0 }}
                  >
                    <span>{isExpanded ? '▾' : '▸'}</span>
                    <span>{groupName}</span>
                    <span style={{ fontWeight: 400, fontSize: '0.85rem', color: '#64748b' }}>({selectedCount}/{itemIds.length})</span>
                  </button>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      disabled={savingPermissions}
                      checked={allSelected}
                      ref={el => { if (el) el.indeterminate = someSelected; }}
                      onChange={e => {
                        if (e.target.checked) {
                          setSelectedPermissionIds(prev => Array.from(new Set([...prev, ...itemIds])));
                        } else {
                          setSelectedPermissionIds(prev => prev.filter(id => !itemIds.includes(id)));
                        }
                      }}
                    />
                    {allSelected ? 'Deselect group' : 'Select group'}
                  </label>
                </div>
                {isExpanded && <div style={{ padding: '0.75rem 1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.75rem' }}>
                  {Object.entries(byModule).map(([modKey, modPerms]) => (
                    <div key={modKey} style={{ border: '1px solid #f1f5f9', borderRadius: '6px', padding: '0.6rem 0.75rem' }}>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1e293b', marginBottom: '0.4rem' }}>{modKey}</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem 0.75rem' }}>
                        {modPerms.map(permission => {
                          const pid = String(permission.id);
                          return <label key={pid} title={permission.permission_key} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              disabled={savingPermissions}
                              checked={selectedPermissionIds.includes(pid)}
                              onChange={event => setSelectedPermissionIds(ids => event.target.checked ? Array.from(new Set([...ids, pid])) : ids.filter(id => id !== pid))}
                            />
                            <span>{permission.action_key}</span>
                          </label>;
                        })}
                      </div>
                    </div>
                  ))}
                </div>}
              </div>;
            })}
          </div>;
        })()}
      </>}
    </section>
  </div>;
}

function CompanyOrganizationPanel() {
  const session = getSession();
  const operator = session?.username;
  const [branches, setBranches] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState(null);
  const [draft, setDraft] = useState({});
  const [revision, setRevision] = useState(0);
  const [orgView, setOrgView] = useState('tables');
  const [orgSearch, setOrgSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [expandedBranches, setExpandedBranches] = useState({});
  const hasGrant = (resource, action) => session?.flatPermissions?.includes(`${resource}.${action}`)
    || hasPermission(operator, 'settings-department-management', action)
    || session?.permissions?.['settings-department-management']?.manage === true;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([getCompanyBranches(), getCompanyDepartments()])
      .then(([branchResult, departmentResult]) => {
        if (!active) return;
        setBranches(branchResult.items || []);
        setDepartments(departmentResult.items || []);
      })
      .catch(loadError => { if (active) setError(loadError.message || 'Branches and departments could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]);

  const openEditor = (kind, item = null) => {
    setError('');
    setNotice('');
    setEditor({ kind, item });
    setDraft(item ? {
      code: kind === 'branch' ? item.branch_code : item.department_code,
      name: kind === 'branch' ? item.branch_name : item.department_name,
      email: item.email || '',
      phone: item.phone || '',
      city: item.city || '',
      address: item.address || '',
      description: item.description || '',
      branchId: item.branch_id || '',
      status: item.status || 'ACTIVE'
    } : { code: '', name: '', email: '', phone: '', city: '', address: '', description: '', branchId: '', status: 'ACTIVE' });
  };

  const save = async event => {
    event.preventDefault();
    if (!editor) return;
    setSaving(true);
    setError('');
    try {
      if (editor.kind === 'branch') {
        const values = {
          branchName: draft.name.trim(),
          email: draft.email.trim() || null,
          phone: draft.phone.trim() || null,
          city: draft.city.trim() || null,
          address: draft.address.trim() || null,
          status: draft.status
        };
        if (editor.item) await updateCompanyBranch(editor.item.id, values);
        else await createCompanyBranch({
          branchCode: draft.code.trim(),
          branchName: values.branchName,
          email: values.email || undefined,
          phone: values.phone || undefined,
          city: values.city || undefined,
          address: values.address || undefined
        });
      } else {
        const values = {
          departmentName: draft.name.trim(),
          branchId: draft.branchId || null,
          description: draft.description.trim() || null,
          status: draft.status
        };
        if (editor.item) await updateCompanyDepartment(editor.item.id, values);
        else await createCompanyDepartment({
          departmentCode: draft.code.trim(), departmentName: values.departmentName,
          branchId: values.branchId, description: values.description || undefined
        });
      }
      setEditor(null);
      setNotice(`${editor.kind === 'branch' ? 'Branch' : 'Department'} ${editor.item ? 'updated' : 'created'} in the company database.`);
      setRevision(value => value + 1);
    } catch (saveError) {
      setError(saveError.message || 'The company record could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (kind, item) => {
    const nextStatus = item.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const label = kind === 'branch' ? item.branch_name : item.department_name;
    if (!window.confirm(`${nextStatus === 'INACTIVE' ? 'Deactivate' : 'Activate'} "${label}"?`)) return;
    setError('');
    setNotice('');
    try {
      if (kind === 'branch') await updateCompanyBranch(item.id, { status: nextStatus });
      else await updateCompanyDepartment(item.id, { status: nextStatus });
      setNotice(`${label} status updated to ${nextStatus}.`);
      setRevision(value => value + 1);
    } catch (statusError) {
      setError(statusError.message || 'Status could not be updated.');
    }
  };

  const term = orgSearch.trim().toLowerCase();
  const matchesStatus = item => statusFilter === 'ALL' || (item.status || 'ACTIVE') === statusFilter;
  const filteredBranches = branches.filter(b =>
    matchesStatus(b)
    && (!term || `${b.branch_code} ${b.branch_name} ${b.city || ''}`.toLowerCase().includes(term))
  );
  const filteredDepartments = departments.filter(d =>
    matchesStatus(d)
    && (branchFilter === 'ALL' || (branchFilter === 'COMPANY_WIDE' ? !d.branch_id : d.branch_id === branchFilter))
    && (!term || `${d.department_code} ${d.department_name}`.toLowerCase().includes(term))
  );

  const summary = {
    totalBranches: branches.length,
    activeBranches: branches.filter(b => (b.status || 'ACTIVE') === 'ACTIVE').length,
    inactiveBranches: branches.filter(b => (b.status || 'ACTIVE') !== 'ACTIVE').length,
    totalDepartments: departments.length,
    activeDepartments: departments.filter(d => (d.status || 'ACTIVE') === 'ACTIVE').length,
    inactiveDepartments: departments.filter(d => (d.status || 'ACTIVE') !== 'ACTIVE').length
  };

  const renderRows = (kind, rows) => <div className="table-wrap">
    <table><thead><tr>
      <th>Code</th>
      <th>Name</th>
      {kind === 'branch' && <th>Address</th>}
      {kind === 'department' && <th>Assigned Branch</th>}
      <th>Status</th>
      <th>Actions</th>
    </tr></thead>
      <tbody>{rows.map(item => <tr key={item.id}>
        <td>{kind === 'branch' ? item.branch_code : item.department_code}</td>
        <td>{kind === 'branch' ? item.branch_name : item.department_name}</td>
        {kind === 'branch' && <td>{[item.city, item.address].filter(Boolean).join(', ') || '—'}</td>}
        {kind === 'department' && <td>{branches.find(branch => branch.id === item.branch_id)?.branch_name || 'Company-wide'}</td>}
        <td><span style={{ fontWeight: 600, color: (item.status || 'ACTIVE') === 'ACTIVE' ? '#15803d' : '#b91c1c' }}>{item.status || 'ACTIVE'}</span></td>
        <td className="access-row-actions">
          <button type="button" disabled={!hasGrant(kind === 'branch' ? 'branches' : 'departments', 'update') && !hasGrant(kind === 'branch' ? 'branches' : 'departments', 'manage')} onClick={() => openEditor(kind, item)}>Edit</button>
          <button type="button" disabled={!hasGrant(kind === 'branch' ? 'branches' : 'departments', 'update') && !hasGrant(kind === 'branch' ? 'branches' : 'departments', 'manage')} onClick={() => setStatus(kind, item)}>{(item.status || 'ACTIVE') === 'ACTIVE' ? 'Deactivate' : 'Activate'}</button>
        </td>
      </tr>)}</tbody>
    </table>
    {!rows.length && <div className="empty">No {kind}s match the current filters.</div>}
  </div>;

  const companyWideDepartments = filteredDepartments.filter(d => !d.branch_id);

  return <section className="panel settings-section">
    <div className="panel-head">
      <div>
        <h2>Organization Management</h2>
        <p>Manage company branches, departments and organizational relationships.</p>
      </div>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button type="button" className={orgView === 'tables' ? 'primary' : ''} onClick={() => setOrgView('tables')}>Tables</button>
        <button type="button" className={orgView === 'structure' ? 'primary' : ''} onClick={() => setOrgView('structure')}>Organization Structure</button>
      </div>
    </div>
    {notice && <div className="success-banner" role="status">{notice}</div>}
    {error && <div className="error-banner" role="alert">{error}</div>}
    {loading ? <div className="page-loading" role="status">Loading company branches and departments...</div> : <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem', marginBottom: '1rem' }}>
        {[
          ['Total Branches', summary.totalBranches],
          ['Active Branches', summary.activeBranches],
          ['Inactive Branches', summary.inactiveBranches],
          ['Total Departments', summary.totalDepartments],
          ['Active Departments', summary.activeDepartments],
          ['Inactive Departments', summary.inactiveDepartments]
        ].map(([label, value]) => (
          <div key={label} style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.75rem 1rem', background: '#f8fafc' }}>
            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{label}</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>{value}</div>
          </div>
        ))}
      </div>

      <div className="filter-bar" style={{ marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <input
          aria-label="Search branches and departments"
          placeholder="Search by code or name..."
          value={orgSearch}
          onChange={e => setOrgSearch(e.target.value)}
          style={{ minWidth: '220px', flex: 1 }}
        />
        <select aria-label="Filter by branch" value={branchFilter} onChange={e => setBranchFilter(e.target.value)}>
          <option value="ALL">All branches</option>
          <option value="COMPANY_WIDE">Company-wide only</option>
          {branches.map(b => <option key={b.id} value={b.id}>{b.branch_name}</option>)}
        </select>
        <select aria-label="Filter by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="ALL">Show All</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
        <button type="button" onClick={() => { setOrgSearch(''); setBranchFilter('ALL'); setStatusFilter('ALL'); }}>Clear Filters</button>
      </div>

      {orgView === 'tables' ? <>
        <div className="panel-head"><div><h3>Branches</h3></div><button type="button" className="primary" disabled={!hasGrant('branches', 'create')} onClick={() => openEditor('branch')}>Create Branch</button></div>
        {renderRows('branch', filteredBranches)}
        <div className="panel-head" style={{ marginTop: '1.25rem' }}><div><h3>Departments</h3></div><button type="button" className="primary" disabled={!hasGrant('departments', 'create')} onClick={() => openEditor('department')}>Create Department</button></div>
        {renderRows('department', filteredDepartments)}
      </> : <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '1rem' }}>
          {session?.companyName || 'Company'}
        </div>
        {filteredBranches.map(branch => {
          const branchDepts = filteredDepartments.filter(d => d.branch_id === branch.id);
          const isOpen = expandedBranches[branch.id] !== false;
          return <div key={branch.id} style={{ border: '1px solid #e2e8f0', borderRadius: '8px', background: '#fff', marginLeft: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.6rem 0.9rem', background: '#f8fafc' }}>
              <button
                type="button"
                onClick={() => setExpandedBranches(prev => ({ ...prev, [branch.id]: !isOpen }))}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.4rem', padding: 0 }}
              >
                <span>{isOpen ? '▾' : '▸'}</span>
                <span>{branch.branch_name} ({branch.branch_code})</span>
                <span style={{ fontSize: '0.8rem', color: (branch.status || 'ACTIVE') === 'ACTIVE' ? '#15803d' : '#b91c1c' }}>[{branch.status || 'ACTIVE'}]</span>
              </button>
              <button type="button" onClick={() => openEditor('branch', branch)}>Edit</button>
            </div>
            {isOpen && <div style={{ padding: '0.5rem 1.25rem' }}>
              {branchDepts.length ? branchDepts.map(d => (
                <div key={d.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.35rem 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span>
                    {d.department_name} ({d.department_code}){' '}
                    <small style={{ color: (d.status || 'ACTIVE') === 'ACTIVE' ? '#15803d' : '#b91c1c' }}>[{d.status || 'ACTIVE'}]</small>
                  </span>
                  <button type="button" onClick={() => openEditor('department', d)}>Edit</button>
                </div>
              )) : <div style={{ fontSize: '0.85rem', color: '#64748b' }}>No departments assigned to this branch.</div>}
            </div>}
          </div>;
        })}
        {companyWideDepartments.length > 0 && <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', background: '#fff', marginLeft: '1rem', padding: '0.6rem 0.9rem' }}>
          <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: '0.4rem' }}>Company-wide Departments</div>
          {companyWideDepartments.map(d => (
            <div key={d.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.35rem 0', borderBottom: '1px solid #f1f5f9' }}>
              <span>
                {d.department_name} ({d.department_code}){' '}
                <small style={{ color: (d.status || 'ACTIVE') === 'ACTIVE' ? '#15803d' : '#b91c1c' }}>[{d.status || 'ACTIVE'}]</small>
              </span>
              <button type="button" onClick={() => openEditor('department', d)}>Edit</button>
            </div>
          ))}
        </div>}
      </div>}
    </>}
    {editor && <div className="modal-backdrop"><form className="modal access-management-modal" onSubmit={save}>
      <div className="modal-head"><h2>{editor.item ? 'Edit' : 'Add'} {editor.kind === 'branch' ? 'Branch' : 'Department'}</h2><button type="button" disabled={saving} onClick={() => setEditor(null)}>×</button></div>
      {!editor.item && <label>{editor.kind === 'branch' ? 'Branch' : 'Department'} code<input required value={draft.code} onChange={event => setDraft(current => ({ ...current, code: event.target.value }))} /></label>}
      <label>{editor.kind === 'branch' ? 'Branch' : 'Department'} name<input required value={draft.name} onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} /></label>
      {editor.kind === 'branch' ? <>
        <div className="form-grid"><label>Email<input type="email" value={draft.email} onChange={event => setDraft(current => ({ ...current, email: event.target.value }))} /></label><label>Phone<input value={draft.phone} onChange={event => setDraft(current => ({ ...current, phone: event.target.value }))} /></label><label>City<input value={draft.city} onChange={event => setDraft(current => ({ ...current, city: event.target.value }))} /></label></div>
        <label>Address<textarea value={draft.address} onChange={event => setDraft(current => ({ ...current, address: event.target.value }))} /></label>
      </> : <>
        <label>Branch<select value={draft.branchId} onChange={event => setDraft(current => ({ ...current, branchId: event.target.value }))}><option value="">No branch</option>{branches.filter(branch => branch.status === 'ACTIVE' || branch.id === draft.branchId).map(branch => <option key={branch.id} value={branch.id}>{branch.branch_name}{branch.status !== 'ACTIVE' ? ' (Inactive)' : ''}</option>)}</select></label>
        <label>Description<textarea value={draft.description} onChange={event => setDraft(current => ({ ...current, description: event.target.value }))} /></label>
      </>}
      {editor.item && <label>Status<select value={draft.status} onChange={event => setDraft(current => ({ ...current, status: event.target.value }))}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></label>}
      {error && <div className="error-banner" role="alert">{error}</div>}
      <div className="form-actions"><button type="button" disabled={saving} onClick={() => setEditor(null)}>Cancel</button><button type="submit" className="primary" disabled={saving || (editor.item
        ? !hasGrant(editor.kind === 'branch' ? 'branches' : 'departments', 'update') && !hasGrant(editor.kind === 'branch' ? 'branches' : 'departments', 'manage')
        : !hasGrant(editor.kind === 'branch' ? 'branches' : 'departments', 'create'))}>{saving ? 'Saving...' : 'Save'}</button></div>
    </form></div>}
  </section>;
}

export function DepartmentManagementPanel() {
  return <CompanyOrganizationPanel />;
}

function LocalDepartmentRecommendationsPanel() {
  const { data, access, refresh } = useAccessData();
  const operator = getSession()?.username;
  const canCreate = hasPermission(operator, 'settings-department-management', 'create');
  const canEdit = hasPermission(operator, 'settings-department-management', 'edit');
  const canManage = hasPermission(operator, 'settings-department-management', 'manage');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState(null);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('success');
  const employees = data.employees || [];
  const visibleDepartments = access.departments.filter(department => {
    const matchesText = !search || department.name.toLowerCase().includes(search.toLowerCase());
    const active = department.isActive;
    return matchesText && (!statusFilter || (statusFilter === 'Active' ? active : !active));
  });
  const openDepartment = department => {
    setEditing(department || {});
    setDraft(department ? {
      ...department,
      employeeIds: [...new Set([
        ...department.employeeIds,
        ...employees.filter(employee => employee.department === department.name).map(employeeKey)
      ])],
      defaultRoleIds: [...department.defaultRoleIds],
      recommendedPermissions: JSON.parse(JSON.stringify(department.recommendedPermissions))
    } : {
      id: '', name: '', isActive: true, managerEmployeeId: '', employeeIds: [],
      defaultRoleIds: [], restrictToRecommended: false, recommendedPermissions: createPermissionMatrix(false)
    });
  };

  const toggleId = (id, values, setter) => setter(values.includes(id) ? values.filter(value => value !== id) : [...values, id]);
  const saveDepartment = event => {
    event.preventDefault();
    if (editing.name ? !canEdit : !canCreate) { setMessageType('error'); setMessage('You do not have permission to change departments.'); return; }
    const name = draft.name.trim();
    if (!name) { setMessageType('error'); setMessage('Enter a department name.'); return; }
    if (access.departments.some(item => item.name.toLowerCase() === name.toLowerCase() && item.id !== editing.id)) {
      setMessageType('error'); setMessage('A department with that name already exists.'); return;
    }
    const previousName = editing.name || '';
    const department = {
      ...draft,
      id: editing.id || `department-${Date.now()}`,
      name,
      employeeIds: [...new Set([...draft.employeeIds, ...(draft.managerEmployeeId ? [draft.managerEmployeeId] : [])])]
    };
    const latest = getData();
    const names = getDepartments(latest.settings);
    latest.settings = { ...(latest.settings || {}), departments: previousName
      ? names.map(item => item === previousName ? name : item)
      : [...names, name] };
    const previousEmployeeIds = editing.employeeIds || [];
    latest.employees = (latest.employees || []).map(employee => {
      const id = employeeKey(employee);
      if (department.employeeIds.includes(id)) return { ...employee, department: name };
      if (previousEmployeeIds.includes(id) && employee.department === previousName) return { ...employee, department: '' };
      return previousName && employee.department === previousName ? { ...employee, department: name } : employee;
    });
    latest.users = (latest.users || []).map(user => {
      const linked = latest.employees.find(employee => employee.username && usernameKey(employee.username) === usernameKey(user.username));
      if (linked) return { ...user, department: linked.department || name };
      return previousName && user.department === previousName ? { ...user, department: name } : user;
    });
    const currentAccess = getAccessControl(latest);
    currentAccess.departments = currentAccess.departments.filter(item => item.name !== previousName && item.name !== name);
    currentAccess.departments.push(department);
    latest.accessControl = normalizeAccessControl(currentAccess, latest);
    saveData(latest);
    saveAccessControl(latest.accessControl);
    refresh();
    setEditing(null);
    setDraft(null);
    setMessageType('success');
    setMessage(`Department ${previousName ? 'updated' : 'created'} successfully.`);
    logActivity(`Department ${previousName ? 'updated' : 'created'}: ${name}`, 'Department Management', previousName ? 'Update' : 'Create');
  };

  const deactivate = department => {
    if (!canManage) { setMessageType('error'); setMessage('You do not have permission to change department status.'); return; }
    const latest = getAccessControl();
    const updated = { ...latest, departments: latest.departments.map(item => item.id === department.id ? { ...item, isActive: !item.isActive } : item) };
    saveAccessControl(updated);
    refresh();
    setMessage(`${department.name} ${department.isActive ? 'deactivated' : 'activated'}. Existing assignments were preserved.`);
    logActivity(`Department ${department.isActive ? 'deactivated' : 'activated'}: ${department.name}`, 'Department Management', department.isActive ? 'Deactivate' : 'Activate');
  };

  return <div className="access-management">
    <section className="panel settings-section">
      <div className="panel-head"><div><h2>Local department access policies</h2><p>Configure browser-side role recommendations. To create company departments and branches used by real sign-in accounts, use the server-managed lists above.</p></div><button className="primary" type="button" disabled={!canCreate} onClick={() => openDepartment(null)}>Add Local Policy</button></div>
      <div className="filter-bar access-filters"><input aria-label="Search departments" placeholder="Search departments..." value={search} onChange={event => setSearch(event.target.value)} /><select aria-label="Filter departments by status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="">All statuses</option><option>Active</option><option>Inactive</option></select></div>
      {message && <div className={`${messageType}-banner`} role="status">{message}</div>}
      <div className="table-wrap"><table><thead><tr><th>Department</th><th>Manager</th><th>Employees</th><th>Default roles</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        {visibleDepartments.map(department => {
          const manager = employees.find(employee => employeeKey(employee) === department.managerEmployeeId);
          const assignedEmployees = employees.filter(employee => employee.department === department.name || department.employeeIds.includes(employeeKey(employee)));
          return <tr key={department.id}>
            <td><b>{department.name}</b></td><td>{manager?.fullName || 'Not assigned'}</td>
            <td><details><summary>{assignedEmployees.length} employees</summary><ul>{assignedEmployees.map(employee => <li key={employeeKey(employee)}>{employee.fullName || employee.name}</li>)}</ul></details></td>
            <td>{department.defaultRoleIds.map(id => access.roles.find(role => role.id === id)?.name).filter(Boolean).join(', ') || 'None'}</td>
            <td>{department.isActive ? 'Active' : 'Inactive'}</td>
            <td className="access-row-actions"><button type="button" onClick={() => openDepartment(department)}>Edit / View</button><button type="button" disabled={!canManage} onClick={() => deactivate(department)}>{department.isActive ? 'Deactivate' : 'Activate'}</button></td>
          </tr>;
        })}
      </tbody></table>{!visibleDepartments.length && <div className="empty">No departments match these filters.</div>}</div>
    </section>

    {editing && draft && <div className="modal-backdrop"><form className="modal access-management-modal" onSubmit={saveDepartment}>
      <div className="modal-head"><h2>{editing.name ? 'Department Details' : 'Create Department'}</h2><button type="button" onClick={() => { setEditing(null); setDraft(null); }}>×</button></div>
      <div className="form-grid">
        <label>Department name<input required value={draft.name} onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} /></label>
        <label>Status<select value={draft.isActive ? 'Active' : 'Inactive'} onChange={event => setDraft(current => ({ ...current, isActive: event.target.value === 'Active' }))}><option>Active</option><option>Inactive</option></select></label>
        <label>Department manager<select value={draft.managerEmployeeId} onChange={event => setDraft(current => ({
          ...current,
          managerEmployeeId: event.target.value,
          employeeIds: event.target.value && !current.employeeIds.includes(event.target.value)
            ? [...current.employeeIds, event.target.value]
            : current.employeeIds
        }))}><option value="">No manager</option>{employees.map(employee => <option key={employeeKey(employee)} value={employeeKey(employee)}>{employee.fullName || employee.name}</option>)}</select></label>
      </div>
      <fieldset><legend>Assign employees</legend><div className="access-role-choices">{employees.map(employee => {
        const id = employeeKey(employee);
        return <label key={id}><input type="checkbox" checked={draft.employeeIds.includes(id)} onChange={() => toggleId(id, draft.employeeIds, employeeIds => setDraft(current => ({ ...current, employeeIds })))} />{employee.fullName || employee.name}</label>;
      })}</div></fieldset>
      <fieldset><legend>Default roles</legend><RoleChoices roles={access.roles} selected={draft.defaultRoleIds} onChange={defaultRoleIds => setDraft(current => ({ ...current, defaultRoleIds }))} /></fieldset>
      <label className="access-inline-check"><input type="checkbox" checked={draft.restrictToRecommended} onChange={event => setDraft(current => ({ ...current, restrictToRecommended: event.target.checked }))} />Restrict department access to checked recommended permissions</label>
      <p className="settings-help">When restriction is enabled, recommended permissions limit role grants. User-level overrides may explicitly allow or deny access.</p>
      <details className="access-department-recommendations"><summary>Recommended department permission matrix</summary>
        <PermissionMatrix matrix={draft.recommendedPermissions} onChange={recommendedPermissions => setDraft(current => ({ ...current, recommendedPermissions }))} label="Recommended department permissions" readOnly={!canManage} />
      </details>
      <div className="form-actions"><button type="button" onClick={() => { setEditing(null); setDraft(null); }}>Cancel</button><button className="primary" disabled={editing.name ? !canEdit : !canCreate}>Save Department</button></div>
    </form></div>}
  </div>;
}

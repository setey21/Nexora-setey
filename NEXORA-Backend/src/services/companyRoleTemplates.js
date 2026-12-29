export const starterRoles = [
  {
    roleCode: 'GENERAL_MANAGER',
    roleName: 'General Manager',
    modules: ['dashboard','calendar','activity-log','item','product','service','employee','customer','supplier','cash-sales','credit-sales','sales-return','purchase-order','goods-receiving','store-request','store-issue','store-transfer','store-return','stock-adjustment','item-consumption','report-executive-dashboard','report-consolidated-business-performance','report-financial-position','report-inventory-stock'],
    actions: ['view','create','edit','approve','reject','print','export']
  },
  {
    roleCode: 'FINANCE_MANAGER',
    roleName: 'Finance Manager',
    modules: ['dashboard','calendar','activity-log','customer','supplier','cash-sales','credit-sales','sales-return','purchase-order','report-executive-dashboard','report-consolidated-business-performance','report-financial-position'],
    actions: ['view','create','edit','approve','reject','print','export']
  },
  {
    roleCode: 'ACCOUNTANT',
    roleName: 'Accountant',
    modules: ['dashboard','calendar','customer','supplier','cash-sales','credit-sales','sales-return','purchase-order','report-executive-dashboard','report-consolidated-business-performance','report-financial-position'],
    actions: ['view','create','edit','print','export']
  },
  {
    roleCode: 'SALES_MANAGER',
    roleName: 'Sales Manager',
    modules: ['dashboard','calendar','item','product','service','customer','cash-sales','credit-sales','sales-return','report-executive-dashboard','report-consolidated-business-performance'],
    actions: ['view','create','edit','approve','reject','print','export']
  },
  {
    roleCode: 'SALES_OFFICER',
    roleName: 'Sales Officer',
    modules: ['dashboard','customer','item','product','service','cash-sales','credit-sales'],
    actions: ['view','create','edit','print']
  },
  {
    roleCode: 'INVENTORY_MANAGER',
    roleName: 'Inventory Manager',
    modules: ['dashboard','calendar','item','product','supplier','misc-store','purchase-order','goods-receiving','store-request','store-issue','store-transfer','store-return','stock-adjustment','item-consumption','report-executive-dashboard','report-consolidated-business-performance','report-inventory-stock'],
    actions: ['view','create','edit','delete','approve','reject','print','export','manage']
  },
  {
    roleCode: 'INVENTORY_OFFICER',
    roleName: 'Inventory Officer',
    modules: ['dashboard','item','product','purchase-order','goods-receiving','store-request','store-issue','store-transfer','store-return','item-consumption'],
    actions: ['view','create','edit','print']
  },
  {
    roleCode: 'HR_MANAGER',
    roleName: 'HR Manager',
    modules: ['dashboard','calendar','employee','settings-security-user-management','settings-department-management','report-employee'],
    actions: ['view','create','edit','manage']
  },
  {
    roleCode: 'AUDITOR',
    roleName: 'Auditor',
    modules: ['dashboard','activity-log','settings-audit-logs','report-executive-dashboard','report-consolidated-business-performance','report-financial-position','report-inventory-stock','cash-sales','credit-sales','sales-return','purchase-order','goods-receiving','store-request','store-issue','store-transfer','store-return','stock-adjustment','item-consumption'],
    actions: ['view','print','export']
  }
];

const moduleAliases = {
  'settings-general-settings': ['general'],
  'settings-security-user-management': ['users'],
  'settings-roles-permissions': ['roles'],
  'settings-department-management': ['departments','branches'],
  'settings-company-preferences': ['preferences'],
  'settings-notification-settings': ['notifications'],
  'settings-backup-restore': ['backups'],
  'settings-audit-logs': ['audit'],
  'system-licence-subscription': ['subscription'],
  'settings-system-information': ['system']
};
const actionAliases = {
  view: ['view','read'],
  edit: ['edit','update'],
  configure: ['configure','manage']
};

async function ensureStarterPermissionCatalog(client) {
  const permissions = new Map();
  for (const role of starterRoles) {
    for (const moduleKey of role.modules) {
      const canonicalModule = (moduleAliases[moduleKey] || [moduleKey])[0];
      for (const actionKey of role.actions) {
        const canonicalAction = actionAliases[actionKey]?.find(action => action === 'read' || action === 'update')
          || actionKey;
        const permissionKey = `${canonicalModule}.${canonicalAction}`;
        permissions.set(permissionKey, [canonicalModule, canonicalAction]);
      }
    }
  }
  for (const [permissionKey, [moduleKey, actionKey]] of permissions) {
    await client.query(`
      INSERT INTO public.permissions(permission_key,module_key,action_key,description)
      VALUES($1,$2,$3,$4)
      ON CONFLICT DO NOTHING
    `, [permissionKey, moduleKey, actionKey, `${moduleKey} ${actionKey}`]);
  }
}

function rolePermissionIds(role, permissions) {
  const permissionIds = new Set();
  for (const moduleKey of role.modules) {
    const moduleKeys = moduleAliases[moduleKey] || [moduleKey];
    for (const actionKey of role.actions) {
      const actionKeys = actionAliases[actionKey] || [actionKey];
      for (const permission of permissions) {
        if (moduleKeys.includes(permission.module_key) && actionKeys.includes(permission.action_key)) {
          permissionIds.add(permission.id);
        }
      }
    }
  }
  return [...permissionIds];
}

export function normalizeRoleCode(roleCode) {
  return String(roleCode || '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export async function createCompanyRole(client, { companyId, roleCode, roleName, description }) {
  const normalizedCode = normalizeRoleCode(roleCode);
  if (!normalizedCode) throw new Error('Role code must contain at least one letter or digit.');

  const findExisting = () => client.query(
    'SELECT * FROM public.roles WHERE company_id=$1 AND UPPER(role_code)=$2 LIMIT 1',
    [companyId, normalizedCode]
  );
  const existing = await findExisting();
  if (existing.rowCount) return { item: existing.rows[0], created: false };

  const inserted = await client.query(`
    INSERT INTO public.roles(company_id,role_code,role_name,description,status)
    VALUES($1,$2,$3,$4,'ACTIVE')
    ON CONFLICT (company_id,role_code) DO NOTHING
    RETURNING *
  `, [companyId, normalizedCode, roleName, description || null]);
  if (inserted.rowCount) return { item: inserted.rows[0], created: true };

  const conflict = await findExisting();
  if (!conflict.rowCount) {
    throw new Error(`Role code "${normalizedCode}" conflicted, but the existing role could not be found.`);
  }
  return { item: conflict.rows[0], created: false };
}

export async function seedCompanyStarterRoles(client, companyId) {
  await ensureStarterPermissionCatalog(client);
  const permissionResult = await client.query(
    'SELECT id,module_key,action_key FROM public.permissions'
  );
  let created = 0;
  for (const role of starterRoles) {
    const existing = await client.query(
      'SELECT 1 FROM public.roles WHERE company_id=$1 AND UPPER(role_code)=UPPER($2) LIMIT 1',
      [companyId, role.roleCode]
    );
    if (existing.rowCount) continue;

    const permissionIds = rolePermissionIds(role, permissionResult.rows);
    if (!permissionIds.length) {
      throw new Error(`No permissions matched starter role ${role.roleName}.`);
    }
    const inserted = await client.query(`
      INSERT INTO public.roles(company_id,role_code,role_name,description,is_system_role,is_editable,status)
      VALUES($1,$2,$3,$4,FALSE,TRUE,'ACTIVE')
      ON CONFLICT (company_id,role_code) DO NOTHING
      RETURNING id
    `, [companyId, role.roleCode, role.roleName, `${role.roleName} starter access profile`]);
    if (!inserted.rowCount) continue;
    await client.query(`
      INSERT INTO public.role_permissions(company_id,role_id,permission_id)
      SELECT $1,$2,p.permission_id FROM UNNEST($3::uuid[]) AS p(permission_id)
      ON CONFLICT DO NOTHING
    `, [companyId, inserted.rows[0].id, permissionIds]);
    created += 1;
  }
  return created;
}

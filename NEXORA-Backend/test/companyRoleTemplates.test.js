import assert from 'node:assert/strict';
import test from 'node:test';
import { createCompanyRole, normalizeRoleCode, seedCompanyStarterRoles, starterRoles } from '../src/services/companyRoleTemplates.js';

test('manual role creation normalizes codes, returns duplicates, and scopes codes by company', async () => {
  const roles = [];
  const savedPermissions = new Map();
  let nextId = 0;
  const client = {
    async query(sql, params = []) {
      if (sql.includes('SELECT * FROM public.roles WHERE company_id=$1 AND UPPER(role_code)=$2')) {
        const role = roles.find(item => item.company_id === params[0] && item.role_code.toUpperCase() === params[1]);
        return { rowCount: role ? 1 : 0, rows: role ? [role] : [] };
      }
      if (sql.includes('INSERT INTO public.roles(company_id,role_code,role_name,description,status)')) {
        assert.match(sql, /ON CONFLICT \(company_id,role_code\) DO NOTHING/);
        const [companyId, roleCode, roleName, description] = params;
        if (roles.some(item => item.company_id === companyId && item.role_code === roleCode)) {
          return { rowCount: 0, rows: [] };
        }
        const role = { id: `role-${++nextId}`, company_id: companyId, role_code: roleCode, role_name: roleName, description, status: 'ACTIVE' };
        roles.push(role);
        return { rowCount: 1, rows: [role] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    }
  };

  const firstSale = await createCompanyRole(client, {
    companyId: 'company-a',
    roleCode: 'sale',
    roleName: 'Sale'
  });
  savedPermissions.set(firstSale.item.id, ['existing-permission']);

  const duplicateSale = await createCompanyRole(client, {
    companyId: 'company-a',
    roleCode: 'SALE',
    roleName: 'Sale duplicate'
  });
  const duplicateMixedCase = await createCompanyRole(client, {
    companyId: 'company-a',
    roleCode: 'SaLe',
    roleName: 'Sale mixed case'
  });
  const cashier = await createCompanyRole(client, {
    companyId: 'company-a',
    roleCode: 'cashier',
    roleName: 'Cashier'
  });
  const otherCompanySale = await createCompanyRole(client, {
    companyId: 'company-b',
    roleCode: 'SALE',
    roleName: 'Sale'
  });

  assert.equal(firstSale.created, true);
  assert.equal(firstSale.item.role_code, 'SALE');
  assert.equal(firstSale.item.status, 'ACTIVE');
  assert.equal(duplicateSale.created, false);
  assert.equal(duplicateMixedCase.created, false);
  assert.equal(duplicateSale.item.id, firstSale.item.id);
  assert.equal(cashier.created, true);
  assert.equal(cashier.item.role_code, 'CASHIER');
  assert.equal(otherCompanySale.created, true);
  assert.notEqual(otherCompanySale.item.id, firstSale.item.id);
  assert.deepEqual(savedPermissions.get(firstSale.item.id), ['existing-permission']);
  assert.equal(normalizeRoleCode('  SaLe / Manager  '), 'SALE_MANAGER');
  assert.equal(roles.length, 3);
});

test('manual role creation returns the row when a concurrent insert wins the unique conflict', async () => {
  let insertedByConcurrentRequest = false;
  const existingRole = { id: 'concurrent-role', company_id: 'company-a', role_code: 'SALE', role_name: 'Sale' };
  const client = {
    async query(sql) {
      if (sql.includes('SELECT * FROM public.roles WHERE company_id=$1 AND UPPER(role_code)=$2')) {
        return { rowCount: insertedByConcurrentRequest ? 1 : 0, rows: insertedByConcurrentRequest ? [existingRole] : [] };
      }
      if (sql.includes('INSERT INTO public.roles(company_id,role_code,role_name,description,status)')) {
        insertedByConcurrentRequest = true;
        return { rowCount: 0, rows: [] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    }
  };

  const result = await createCompanyRole(client, {
    companyId: 'company-a',
    roleCode: 'sale',
    roleName: 'Sale'
  });

  assert.equal(result.created, false);
  assert.equal(result.item.id, existingRole.id);
});

test('starter roles are created from real permission catalog entries and seeding is repeatable', async () => {
  const savedRoles = new Map([['company-1:GENERAL_MANAGER', { id: 'existing-general-manager' }]]);
  const insertedPermissions = [];
  const roleGrants = new Map([['existing-general-manager', ['keep-this-grant']]]);
  const catalog = new Map([['dashboard.read', { id: 'perm-dashboard-read', module_key: 'dashboard', action_key: 'read' }]]);
  let nextPermissionId = 0;
  let nextRoleId = 0;
  const client = {
    async query(sql, params = []) {
      if (sql.includes('SELECT id,module_key,action_key FROM public.permissions')) {
        return { rowCount: catalog.size, rows: [...catalog.values()] };
      }
      if (sql.includes('INSERT INTO public.permissions')) {
        if (!catalog.has(params[0])) {
          nextPermissionId += 1;
          catalog.set(params[0], { id: `perm-${nextPermissionId}`, module_key: params[1], action_key: params[2] });
        }
        return { rowCount: 1, rows: [] };
      }
      if (sql.includes('SELECT 1 FROM public.roles')) {
        const role = savedRoles.get(`${params[0]}:${params[1].toUpperCase()}`);
        return { rowCount: role ? 1 : 0, rows: role ? [role] : [] };
      }
      if (sql.includes('INSERT INTO public.roles')) {
        const key = `${params[0]}:${params[1].toUpperCase()}`;
        if (savedRoles.has(key)) return { rowCount: 0, rows: [] };
        nextRoleId += 1;
        const role = { id: `role-${nextRoleId}` };
        savedRoles.set(key, role);
        return { rowCount: 1, rows: [role] };
      }
      if (sql.includes('INSERT INTO public.role_permissions')) {
        insertedPermissions.push(params);
        roleGrants.set(params[1], params[2]);
        return { rowCount: 1, rows: [] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    }
  };

  const firstRun = await seedCompanyStarterRoles(client, 'company-1');
  const secondRun = await seedCompanyStarterRoles(client, 'company-1');

  assert.equal(firstRun, starterRoles.length - 1);
  assert.equal(secondRun, 0);
  assert.equal(savedRoles.size, starterRoles.length);
  assert.equal(insertedPermissions.length, starterRoles.length - 1);
  assert.ok(insertedPermissions.every(([, , permissionIds]) => permissionIds.includes('perm-dashboard-read')));
  assert.ok(catalog.size > 1);
  assert.deepEqual(roleGrants.get('existing-general-manager'), ['keep-this-grant']);
});

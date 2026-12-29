import assert from 'node:assert/strict';
import test from 'node:test';
import { replaceCompanyRolePermissions } from '../src/services/companyRolePermissions.js';

const companyA = '00000000-0000-4000-8000-000000000001';
const companyB = '00000000-0000-4000-8000-000000000002';
const roleA = '00000000-0000-4000-8000-000000000011';
const roleB = '00000000-0000-4000-8000-000000000012';
const roleOtherCompany = '00000000-0000-4000-8000-000000000013';
const permissionA = '00000000-0000-4000-8000-000000000021';
const permissionB = '00000000-0000-4000-8000-000000000022';
const permissionOther = '00000000-0000-4000-8000-000000000023';

function makeClient({ failInsert = false } = {}) {
  const roles = new Map([
    [`${companyA}:${roleA}`, roleA],
    [`${companyA}:${roleB}`, roleB],
    [`${companyB}:${roleOtherCompany}`, roleOtherCompany]
  ]);
  const permissions = new Set([permissionA, permissionB, permissionOther]);
  const committedGrants = new Map([
    [`${companyA}:${roleA}`, [permissionA]],
    [`${companyA}:${roleB}`, [permissionOther]]
  ]);
  let transactionGrants;
  const calls = [];
  const client = {
    async query(sql, params = []) {
      const statement = sql.trim();
      calls.push({ statement, params });
      if (statement === 'BEGIN') {
        transactionGrants = new Map([...committedGrants].map(([key, ids]) => [key, [...ids]]));
        return { rowCount: null, rows: [] };
      }
      if (statement.startsWith("SELECT set_config('app.current_company_id'")) return { rowCount: 1, rows: [] };
      if (statement.startsWith('SELECT id FROM public.roles')) {
        const role = roles.get(`${params[1]}:${params[0]}`);
        return { rowCount: role ? 1 : 0, rows: role ? [{ id: role }] : [] };
      }
      if (statement.startsWith('SELECT id FROM public.permissions')) {
        return { rowCount: params[0].filter(id => permissions.has(id)).length, rows: params[0].filter(id => permissions.has(id)).map(id => ({ id })) };
      }
      if (statement.startsWith('DELETE FROM public.role_permissions')) {
        transactionGrants.set(`${params[0]}:${params[1]}`, []);
        return { rowCount: 1, rows: [] };
      }
      if (statement.startsWith('INSERT INTO public.role_permissions')) {
        if (failInsert) throw new Error('simulated insert failure');
        const key = `${params[0]}:${params[1]}`;
        transactionGrants.set(key, [...new Set(params[2].flatMap(id => [
          ...(transactionGrants.get(key) || []),
          id
        ]))]);
        return { rowCount: params[2].length, rows: [] };
      }
      if (statement === 'COMMIT') {
        committedGrants.clear();
        for (const [key, ids] of transactionGrants) committedGrants.set(key, [...ids]);
        transactionGrants = undefined;
        return { rowCount: null, rows: [] };
      }
      if (statement === 'ROLLBACK') {
        transactionGrants = undefined;
        return { rowCount: null, rows: [] };
      }
      throw new Error(`Unexpected query: ${statement}`);
    }
  };
  return { client, calls, committedGrants };
}

test('permission replacement scopes to one company role and avoids duplicate grants', async () => {
  const { client, calls, committedGrants } = makeClient();
  const result = await replaceCompanyRolePermissions(client, {
    companyId: companyA,
    roleId: roleA,
    permissionIds: [permissionB, permissionB]
  });

  assert.deepEqual(result, { roleFound: true, invalidPermissionIds: [] });
  assert.deepEqual(committedGrants.get(`${companyA}:${roleA}`), [permissionB]);
  assert.deepEqual(committedGrants.get(`${companyA}:${roleB}`), [permissionOther]);
  assert.ok(calls.some(({ statement }) => statement.includes("set_config('app.current_company_id'")));
  assert.ok(calls.some(({ statement }) => statement.includes('ON CONFLICT DO NOTHING')));
});

test('permission replacement rejects foreign-company roles and unknown permission IDs without changes', async () => {
  const foreign = makeClient();
  const foreignRole = await replaceCompanyRolePermissions(foreign.client, {
    companyId: companyA,
    roleId: roleOtherCompany,
    permissionIds: [permissionB]
  });
  assert.deepEqual(foreignRole, { roleFound: false });
  assert.deepEqual(foreign.committedGrants.get(`${companyA}:${roleA}`), [permissionA]);
  assert.ok(!foreign.calls.some(({ statement }) => statement.startsWith('DELETE FROM public.role_permissions')));

  const invalid = makeClient();
  const invalidPermission = await replaceCompanyRolePermissions(invalid.client, {
    companyId: companyA,
    roleId: roleA,
    permissionIds: [permissionB, '00000000-0000-4000-8000-000000000099']
  });
  assert.equal(invalidPermission.roleFound, true);
  assert.equal(invalidPermission.invalidPermissionIds.length, 1);
  assert.deepEqual(invalid.committedGrants.get(`${companyA}:${roleA}`), [permissionA]);
  assert.ok(!invalid.calls.some(({ statement }) => statement.startsWith('DELETE FROM public.role_permissions')));
});

test('permission replacement rolls back changes when the database insert fails', async () => {
  const { client, calls, committedGrants } = makeClient({ failInsert: true });

  await assert.rejects(
    replaceCompanyRolePermissions(client, {
      companyId: companyA,
      roleId: roleA,
      permissionIds: [permissionB]
    }),
    /simulated insert failure/
  );

  assert.deepEqual(committedGrants.get(`${companyA}:${roleA}`), [permissionA]);
  assert.ok(calls.some(({ statement }) => statement === 'ROLLBACK'));
  assert.ok(!calls.some(({ statement }) => statement === 'COMMIT'));
});

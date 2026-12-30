import assert from 'node:assert/strict';
import test from 'node:test';
import { withCompanyTransaction } from '../src/database/transaction.js';
import { createCompanyEmployeeInTransaction } from '../src/services/employeeRegistration.js';

const companyId = '00000000-0000-4000-8000-000000000001';
const actorMembershipId = '00000000-0000-4000-8000-000000000002';
const employeeId = '00000000-0000-4000-8000-000000000003';
const membershipId = '00000000-0000-4000-8000-000000000005';
const departmentId = '00000000-0000-4000-8000-000000000006';
const branchId = '00000000-0000-4000-8000-000000000007';
const roleId = '00000000-0000-4000-8000-000000000008';

const validData = {
  code: 'EMP-00012',
  fullName: 'Taylor Employee',
  email: 'taylor@example.test',
  phone: '+251900000000',
  departmentId,
  branchId,
  position: 'Analyst',
  status: 'ACTIVE',
  createLogin: true,
  username: 'taylor.employee',
  password: 'StrongTestPassword!12',
  roleIds: [roleId]
};

function fakePool({
  departments = [{ id: departmentId, companyId }],
  branches = [{ id: branchId, companyId }],
  roles = [{ id: roleId, companyId }]
} = {}) {
  const calls = [];
  const client = {
    async query(statement, params = []) {
      const sql = statement.replace(/\s+/g, ' ').trim();
      calls.push({ sql, params });

      if (sql === "SELECT set_config('app.current_company_id', $1::text, true)") {
        return { rowCount: 1, rows: [] };
      }
      if (sql.includes('FROM public.departments')) {
        const found = departments.some(row => row.id === params[0] && row.companyId === params[1]);
        return { rowCount: found ? 1 : 0, rows: [] };
      }
      if (sql.includes('FROM public.branches')) {
        const found = branches.some(row => row.id === params[0] && row.companyId === params[1]);
        return { rowCount: found ? 1 : 0, rows: [] };
      }
      if (sql.includes('FROM public.roles')) {
        const rows = roles
          .filter(row => row.companyId === params[0] && params[1].includes(row.id))
          .map(row => ({ id: row.id }));
        return { rowCount: rows.length, rows };
      }
      if (sql.includes('LOWER(COALESCE(data->>\'email\'')) {
        return { rowCount: 0, rows: [] };
      }
      if (sql.includes('UPPER(COALESCE(code')) return { rowCount: 0, rows: [] };
      if (sql.includes('INSERT INTO public.erp_parties')) {
        return {
          rowCount: 1,
          rows: [{
            id: employeeId,
            company_id: companyId,
            party_type: 'EMPLOYEE',
            code: params[1],
            name: params[2],
            data: JSON.parse(params[3]),
            status: params[4]
          }]
        };
      }
      if (sql.includes('FROM public.users')) return { rowCount: 0, rows: [] };
      if (sql.includes('INSERT INTO public.users')) return { rowCount: 1, rows: [] };
      if (sql.includes('INSERT INTO public.company_memberships')) {
        return { rowCount: 1, rows: [{ id: membershipId }] };
      }
      if (sql.includes('INSERT INTO public.company_audit_logs')) return { rowCount: 1, rows: [] };
      if (sql.includes('INSERT INTO public.membership_roles')) return { rowCount: 1, rows: [] };
      return { rowCount: 1, rows: [{ max_code: 0 }] };
    },
    release() {
      calls.push({ sql: 'RELEASE', params: [] });
    }
  };
  return {
    calls,
    async connect() {
      calls.push({ sql: 'CONNECT', params: [] });
      return client;
    }
  };
}

function createRegistration(pool, data = validData, actorMembership = actorMembershipId) {
  return withCompanyTransaction(companyId, client => createCompanyEmployeeInTransaction(client, {
    companyId,
    actorMembershipId: actorMembership,
    data,
    req: { ip: '127.0.0.1', get: () => 'test-agent' }
  }), pool);
}

test('valid employee and login creation uses authenticated company references in one transaction', async () => {
  const pool = fakePool();
  const result = await createRegistration(pool);

  assert.equal(result.employee.id, employeeId);
  assert.equal(result.employee.company_id, companyId);
  assert.equal(result.account.userId, pool.calls.find(call => (
    call.sql.includes('INSERT INTO public.users')
  )).params[0]);
  assert.equal(result.account.membershipId, membershipId);
  assert.equal(result.account.status, 'ACTIVE');
  assert.deepEqual(result.account.roleIds, [roleId]);
  const partyInsert = pool.calls.find(call => call.sql.includes('INSERT INTO public.erp_parties'));
  const partyData = JSON.parse(partyInsert.params[3]);
  assert.equal(Object.hasOwn(partyData, 'password'), false);
  assert.equal(Object.hasOwn(partyData, 'passwordHash'), false);
  assert.equal(partyData.status, 'ACTIVE');
  assert.ok(pool.calls.some(call => call.sql === 'COMMIT'));
  assert.ok(pool.calls.every(call => !call.sql.includes('INSERT INTO public.company_memberships')
    || call.params[0] === companyId));
  const userInsert = pool.calls.find(call => call.sql.includes('INSERT INTO public.users'));
  const membershipInsert = pool.calls.find(call => call.sql.includes('INSERT INTO public.company_memberships'));
  assert.doesNotMatch(userInsert.sql, /RETURNING/i);
  assert.equal(membershipInsert.params[1], result.account.userId);
  const markerIndex = pool.calls.findIndex(call => (
    call.sql.includes("set_config('app.employee_registration_user_id'")
    && !call.sql.includes("set_config('app.employee_registration_user_id', '', true)")
  ));
  const userInsertIndex = pool.calls.findIndex(call => call.sql.includes('INSERT INTO public.users'));
  const clearIndex = pool.calls.findIndex(call => (
    call.sql.includes("set_config('app.employee_registration_user_id', '', true)")
  ));
  assert.ok(markerIndex >= 0 && markerIndex < userInsertIndex);
  assert.ok(clearIndex > userInsertIndex);
  assert.deepEqual(pool.calls[markerIndex].params.slice(1), [employeeId, actorMembershipId]);
});

test('employee login creation requires an authenticated company membership', async () => {
  const pool = fakePool();
  await assert.rejects(
    createRegistration(pool, validData, null),
    error => error.status === 403 && error.apiCode === 'COMPANY_MEMBERSHIP_REQUIRED'
  );
  assert.ok(!pool.calls.some(call => call.sql.includes('INSERT INTO public.erp_parties')));
});

test('invalid department is rejected before creating employee or account records', async () => {
  const pool = fakePool({
    departments: [{ id: departmentId, companyId: '00000000-0000-4000-8000-000000000009' }]
  });

  await assert.rejects(createRegistration(pool), error => (
    error.status === 400 && error.apiCode === 'INVALID_DEPARTMENT'
  ));
  assert.ok(!pool.calls.some(call => call.sql.includes('INSERT INTO public.erp_parties')));
  assert.ok(pool.calls.some(call => call.sql === 'ROLLBACK'));
});

test('invalid or inactive role is rejected before creating employee or account records', async () => {
  const pool = fakePool({ roles: [] });

  await assert.rejects(createRegistration(pool), error => (
    error.status === 400 && error.apiCode === 'INVALID_ROLE_ASSIGNMENT'
  ));
  assert.ok(!pool.calls.some(call => call.sql.includes('INSERT INTO public.erp_parties')));
  assert.ok(pool.calls.some(call => call.sql === 'ROLLBACK'));
});

test('cross-company branch reference is rejected using authenticated company scope', async () => {
  const pool = fakePool({
    branches: [{ id: branchId, companyId: '00000000-0000-4000-8000-000000000009' }]
  });

  await assert.rejects(createRegistration(pool), error => (
    error.status === 400 && error.apiCode === 'INVALID_BRANCH'
  ));
  const branchCheck = pool.calls.find(call => call.sql.includes('FROM public.branches'));
  assert.deepEqual(branchCheck.params, [branchId, companyId]);
  assert.ok(!pool.calls.some(call => call.sql.includes('INSERT INTO public.erp_parties')));
});

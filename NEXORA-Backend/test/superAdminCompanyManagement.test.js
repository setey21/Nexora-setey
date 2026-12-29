import assert from 'node:assert/strict';
import test from 'node:test';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://production.invalid/neondb';
process.env.TEST_DATABASE_URL = 'postgresql://test.invalid/nexora_test';

const [{ createApp }, { pool }] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/db.js')
]);
const {
  encryptVerificationCode,
  verificationCodeHash
} = await import('../src/services/companyVerification.js');

const companyId = '00000000-0000-4000-8000-000000000101';
process.env.COMPANY_VERIFICATION_ENCRYPTION_KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
const adminSession = {
  session_id: 'session-admin',
  id: 'admin-a',
  full_name: 'Platform Admin',
  username: 'platform-admin',
  email: 'admin@example.test',
  status: 'ACTIVE',
  is_active: true
};

function mockAuthentication(t, { permissionAllowed = true } = {}) {
  t.mock.method(pool, 'query', async statement => {
    if (statement.includes('FROM nexora_super_admin.super_admin_sessions')) {
      return { rows: [adminSession], rowCount: 1 };
    }
    if (statement.includes('FROM nexora_super_admin.super_admin_role_assignments')) {
      return { rows: permissionAllowed ? [{ '?column?': 1 }] : [], rowCount: permissionAllowed ? 1 : 0 };
    }
    throw new Error(`Unexpected pool query: ${statement}`);
  });
}

function statusClient({ currentStatus = 'ACTIVE' } = {}) {
  const calls = [];
  const client = {
    async query(statement, params = []) {
      const sql = statement.trim();
      calls.push({ sql, params });
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [], rowCount: 0 };
      if (sql.startsWith("SELECT set_config('app.current_company_id'")) return { rows: [], rowCount: 1 };
      if (sql.includes('FROM public.companies WHERE id=$1 FOR UPDATE')) {
        return {
          rows: [{
            id: companyId,
            company_code: 'NX-A1',
            company_name: 'Company A',
            status: currentStatus,
            subscription_status: 'ACTIVE',
            subscription_start_date: null,
            subscription_expiry_date: null,
            verification_code_status: 'VERIFIED',
            approved_at: null
          }],
          rowCount: 1
        };
      }
      if (sql.startsWith('UPDATE public.companies')) {
        return {
          rows: [{
            id: companyId,
            company_code: 'NX-A1',
            company_name: 'Company A',
            status: params[1],
            subscription_status: 'ACTIVE',
            subscription_start_date: null,
            subscription_expiry_date: null
          }],
          rowCount: 1
        };
      }
      if (sql.startsWith('UPDATE public.user_sessions')) {
        return { rows: [{ id: 'company-session' }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO nexora_super_admin.super_admin_audit_logs')) {
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected client query: ${sql}`);
    },
    release() {}
  };
  return { client, calls };
}

async function withServer(app, callback) {
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  try {
    await callback(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('Super Admin company endpoints reject requests without a Super Admin session', async t => {
  t.mock.method(pool, 'query', async () => {
    throw new Error('Database must not be queried for a request without a session.');
  });

  await withServer(createApp(), async baseUrl => {
    const response = await fetch(`${baseUrl}/api/v1/super-admin/companies`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'Super Admin authentication required.');
  });
});

test('Super Admin company deactivation scopes RLS, revokes sessions, and audits in one transaction', async t => {
  mockAuthentication(t);
  const mock = statusClient();
  t.mock.method(pool, 'connect', async () => mock.client);

  await withServer(createApp(), async baseUrl => {
    const response = await fetch(`${baseUrl}/api/v1/super-admin/companies/${companyId}/status`, {
      method: 'PATCH',
      headers: {
        Cookie: 'nexora_super_admin_sid=mock-admin-session',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: 'INACTIVE', reason: 'Company requested deactivation.' })
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.company.status, 'INACTIVE');
    assert.equal(result.revokedSessions, 1);
  });

  assert.ok(mock.calls.some(call => call.sql.includes("set_config('app.current_company_id'")));
  assert.ok(mock.calls.some(call => call.sql.startsWith('UPDATE public.user_sessions')));
  const audit = mock.calls.find(call => call.sql.includes('INSERT INTO nexora_super_admin.super_admin_audit_logs'));
  assert.equal(audit.params[2], 'COMPANY_DEACTIVATED');
  assert.ok(mock.calls.some(call => call.sql === 'COMMIT'));
});

test('Super Admin company administration rejects missing permission before acquiring a client', async t => {
  mockAuthentication(t, { permissionAllowed: false });
  t.mock.method(pool, 'connect', async () => {
    throw new Error('Database client must not be acquired without permission.');
  });

  await withServer(createApp(), async baseUrl => {
    const response = await fetch(`${baseUrl}/api/v1/super-admin/companies/${companyId}/status`, {
      method: 'PATCH',
      headers: {
        Cookie: 'nexora_super_admin_sid=mock-admin-session',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: 'INACTIVE' })
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'PERMISSION_DENIED');
  });
});

test('Super Admin suspension records its reason and actor, revokes sessions, and audits', async t => {
  mockAuthentication(t);
  const mock = statusClient();
  t.mock.method(pool, 'connect', async () => mock.client);

  await withServer(createApp(), async baseUrl => {
    const response = await fetch(`${baseUrl}/api/v1/super-admin/companies/${companyId}/status`, {
      method: 'PATCH',
      headers: {
        Cookie: 'nexora_super_admin_sid=mock-admin-session',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: 'SUSPENDED', reason: 'Policy review.' })
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.company.status, 'SUSPENDED');
    assert.equal(result.revokedSessions, 1);
  });

  const update = mock.calls.find(call => call.sql.startsWith('UPDATE public.companies'));
  assert.match(update.sql, /suspension_reason=CASE/);
  assert.match(update.sql, /suspended_by_super_admin_id=CASE/);
  assert.match(update.sql, /suspended_at=CASE/);
  assert.deepEqual(update.params.slice(1), ['SUSPENDED', 'Policy review.', 'admin-a']);
  const audit = mock.calls.find(call => call.sql.includes('INSERT INTO nexora_super_admin.super_admin_audit_logs'));
  assert.equal(audit.params[2], 'COMPANY_SUSPENDED');
  assert.ok(mock.calls.some(call => call.sql === 'COMMIT'));
});

test('Super Admin activation updates company status without changing subscription status', async t => {
  mockAuthentication(t);
  const mock = statusClient({ currentStatus: 'INACTIVE' });
  t.mock.method(pool, 'connect', async () => mock.client);

  await withServer(createApp(), async baseUrl => {
    const response = await fetch(`${baseUrl}/api/v1/super-admin/companies/${companyId}/status`, {
      method: 'PATCH',
      headers: {
        Cookie: 'nexora_super_admin_sid=mock-admin-session',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: 'ACTIVE' })
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.company.status, 'ACTIVE');
    assert.equal(result.company.subscriptionStatus, 'ACTIVE');
    assert.equal(result.revokedSessions, 0);
  });

  const statusUpdate = mock.calls.find(call => call.sql.startsWith('UPDATE public.companies'));
  assert.equal(statusUpdate.params[1], 'ACTIVE');
  assert.equal(mock.calls.some(call => call.sql.startsWith('UPDATE public.user_sessions')), false);
  const audit = mock.calls.find(call => call.sql.includes('INSERT INTO nexora_super_admin.super_admin_audit_logs'));
  assert.equal(audit.params[2], 'COMPANY_ACTIVATED');
});

test('verification-code listing searches company data without mutating or regenerating codes', async t => {
  const encrypted = encryptVerificationCode('NXR-ABCD-EFGH-C234');
  const queries = [];
  t.mock.method(pool, 'query', async (statement, params) => {
    queries.push({ statement, params });
    if (statement.includes('FROM nexora_super_admin.super_admin_sessions')) {
      return { rows: [adminSession], rowCount: 1 };
    }
    if (statement.includes('FROM nexora_super_admin.super_admin_role_assignments')) {
      return { rows: [{ '?column?': 1 }], rowCount: 1 };
    }
    if (statement.includes('COUNT(*)::int AS total FROM public.companies')) {
      return { rows: [{ total: 1 }], rowCount: 1 };
    }
    if (statement.includes('FROM public.companies c')) {
      return {
        rows: [{
          id: companyId,
          company_code: 'NX-A1',
          company_name: 'Company A',
          status: 'INACTIVE',
          subscription_status: 'TRIAL',
          verification_code_hash: verificationCodeHash('NXR-ABCD-EFGH-C234'),
          verification_code_ciphertext: encrypted.ciphertext,
          verification_code_iv: encrypted.iv,
          verification_code_auth_tag: encrypted.authTag,
          verification_code_expires_at: '2099-01-01T00:00:00.000Z',
          verification_code_status: 'ACTIVE',
          verification_code_generated_at: '2026-01-01T00:00:00.000Z',
          created_at: '2026-01-01T00:00:00.000Z'
        }],
        rowCount: 1
      };
    }
    throw new Error(`Unexpected pool query: ${statement}`);
  });

  await withServer(createApp(), async baseUrl => {
    const response = await fetch(`${baseUrl}/api/v1/super-admin/verification-codes?page=1&pageSize=20&search=Company&status=INACTIVE`, {
      headers: { Cookie: 'nexora_super_admin_sid=mock-admin-session' }
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.items[0].verificationCode, 'NXR-ABCD-EFGH-C234');
    assert.equal(result.items[0].status, 'INACTIVE');
    assert.equal(result.items[0].subscriptionStatus, 'TRIAL');
  });

  const listQuery = queries.find(call => call.statement.includes('LIMIT $3 OFFSET $4'));
  assert.deepEqual(listQuery.params, ['Company', 'INACTIVE', 20, 0]);
  assert.equal(queries.some(call => /\b(INSERT|UPDATE|DELETE)\b/i.test(call.statement)), false);
});

test('verification-code listing fails closed when stored encrypted data is corrupted', async t => {
  const encrypted = encryptVerificationCode('NXR-ABCD-EFGH-C234');
  t.mock.method(pool, 'query', async statement => {
    if (statement.includes('FROM nexora_super_admin.super_admin_sessions')) {
      return { rows: [adminSession], rowCount: 1 };
    }
    if (statement.includes('FROM nexora_super_admin.super_admin_role_assignments')) {
      return { rows: [{ '?column?': 1 }], rowCount: 1 };
    }
    if (statement.includes('COUNT(*)::int AS total FROM public.companies')) {
      return { rows: [{ total: 1 }], rowCount: 1 };
    }
    if (statement.includes('FROM public.companies c')) {
      return {
        rows: [{
          id: companyId,
          company_code: 'NX-A1',
          company_name: 'Company A',
          status: 'ACTIVE',
          subscription_status: 'TRIAL',
          verification_code_hash: verificationCodeHash('NXR-ABCD-EFGH-C234'),
          verification_code_ciphertext: encrypted.ciphertext,
          verification_code_iv: 'corrupt-iv',
          verification_code_auth_tag: encrypted.authTag,
          verification_code_expires_at: '2099-01-01T00:00:00.000Z',
          verification_code_status: 'ACTIVE',
          verification_code_generated_at: '2026-01-01T00:00:00.000Z',
          created_at: '2026-01-01T00:00:00.000Z'
        }],
        rowCount: 1
      };
    }
    throw new Error(`Unexpected pool query: ${statement}`);
  });

  await withServer(createApp(), async baseUrl => {
    const response = await fetch(`${baseUrl}/api/v1/super-admin/verification-codes`, {
      headers: { Cookie: 'nexora_super_admin_sid=mock-admin-session' }
    });
    assert.equal(response.status, 500);
    const result = await response.json();
    assert.equal(result.error, 'Unexpected server error.');
    assert.equal(JSON.stringify(result).includes('NXR-ABCD-EFGH-C234'), false);
  });
});

test('company registration persists registration number and keeps company/subscription status separate', async t => {
  mockAuthentication(t);
  const calls = [];
  const companyRecord = {
    id: companyId,
    company_code: 'NX-NEW-COMPANY',
    company_name: 'New Company',
    status: 'INACTIVE',
    subscription_status: 'TRIAL'
  };
  const client = {
    async query(statement, params = []) {
      const sql = statement.trim();
      calls.push({ sql, params });
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [], rowCount: 0 };
      if (sql.includes('pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
      if (sql.includes("nextval('public.nexora_company_code_seq')")) {
        return { rows: [{ company_code: 'NXR-2026-000001' }], rowCount: 1 };
      }
      if (sql.includes('AS company_code_exists')) {
        return {
          rows: [{
            company_code_exists: false,
            registration_number_exists: false,
            tin_number_exists: false
          }],
          rowCount: 1
        };
      }
      if (sql.includes('AS username_exists')) {
        return { rows: [{ username_exists: false, email_exists: false }], rowCount: 1 };
      }
      if (sql.startsWith('SELECT r.id,r.company_id,r.role_name,r.description')) {
        return {
          rows: [{
            id: '00000000-0000-4000-8000-000000000201',
            company_id: '00000000-0000-4000-8000-000000000202',
            role_name: 'Company Administrator',
            description: 'Company administrator template'
          }],
          rowCount: 1
        };
      }
      if (sql.includes('SELECT 1 FROM public.companies WHERE verification_code_hash=$1')) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.startsWith('INSERT INTO public.companies')) {
        return { rows: [companyRecord], rowCount: 1 };
      }
      if (sql.startsWith('INSERT INTO public.branches')) {
        return { rows: [{ id: '00000000-0000-4000-8000-000000000207' }], rowCount: 1 };
      }
      if (sql.startsWith('INSERT INTO public.users')) {
        return { rows: [{ id: '00000000-0000-4000-8000-000000000203' }], rowCount: 1 };
      }
      if (sql.startsWith('INSERT INTO public.company_memberships')) {
        return { rows: [{ id: '00000000-0000-4000-8000-000000000204' }], rowCount: 1 };
      }
      if (sql.startsWith('INSERT INTO public.roles')) {
        return { rows: [{ id: '00000000-0000-4000-8000-000000000205' }], rowCount: 1 };
      }
      if (sql.startsWith('INSERT INTO public.permissions')) return { rows: [], rowCount: 1 };
      if (sql === 'SELECT id,module_key,action_key FROM public.permissions') {
        return {
          rows: [{
            id: '00000000-0000-4000-8000-000000000206',
            module_key: 'dashboard',
            action_key: 'view'
          }],
          rowCount: 1
        };
      }
      if (sql.startsWith('SELECT 1 FROM public.roles WHERE company_id=$1 AND UPPER(role_code)')) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.startsWith('INSERT INTO public.role_permissions')) return { rows: [], rowCount: 1 };
      if (sql.startsWith('INSERT INTO public.membership_roles')) return { rows: [], rowCount: 1 };
      if (sql.startsWith('UPDATE public.companies') && sql.includes('verification_code_hash')) {
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO nexora_super_admin.super_admin_audit_logs')) return { rows: [], rowCount: 1 };
      throw new Error(`Unexpected registration query: ${sql}`);
    },
    release() {}
  };
  t.mock.method(pool, 'connect', async () => client);

  await withServer(createApp(), async baseUrl => {
    const response = await fetch(`${baseUrl}/api/v1/super-admin/companies`, {
      method: 'POST',
      headers: {
        Cookie: 'nexora_super_admin_sid=mock-admin-session',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        companyName: 'New Company',
        businessType: 'Retail Business',
        companyCode: 'NX-CLIENT-CONTROLLED',
        registrationNumber: 'REG-NEW-01',
        tinNumber: '1234567890',
        status: 'INACTIVE',
        subscriptionStatus: 'TRIAL',
        systemAdminFullName: 'Company Admin',
        systemAdminUsername: 'company-admin-new',
        systemAdminEmail: 'company-admin-new@example.test',
        initialPassword: 'SafePassword123!'
      })
    });
    assert.equal(response.status, 201);
    const result = await response.json();
    assert.equal(result.company.status, 'INACTIVE');
    assert.equal(result.company.subscription_status, 'TRIAL');
  });

  const companyInsert = calls.find(call => call.sql.startsWith('INSERT INTO public.companies'));
  assert.match(companyInsert.sql, /tin_number,registration_number/);
  assert.match(
    companyInsert.sql,
    /VALUES \(\$1,\$2,\$3,\$4,\$5,\$6,\$7,\$8,\$9,\$10,\$11,\$12,\$13,\$14,\$15,\$16,\$17,\$18::jsonb,\$19,\$20\) RETURNING \*/
  );
  assert.equal(companyInsert.params[0], 'NXR-2026-000001');
  assert.equal(companyInsert.params[9], '1234567890');
  assert.equal(companyInsert.params[10], 'REG-NEW-01');
  assert.equal(companyInsert.params[18], 'INACTIVE');
  assert.equal(companyInsert.params[19], 'TRIAL');
  const branchInsert = calls.find(call => call.sql.startsWith('INSERT INTO public.branches'));
  assert.match(branchInsert.sql, /is_head_office/);
  assert.equal(branchInsert.params[0], companyId);
  assert.equal(branchInsert.params[2], 'Head Office');
  assert.equal(calls.filter(call => call.sql.includes('INSERT INTO nexora_super_admin.super_admin_audit_logs')).length, 3);
  assert.ok(calls.some(call => call.sql === 'COMMIT'));
});

async function assertDuplicateRegistration(t, duplicateField, expectedMessage) {
  mockAuthentication(t, { permissionAllowed: true });
  const calls = [];
  const duplicateResult = {
    company_code_exists: false,
    registration_number_exists: false,
    tin_number_exists: false
  };
  duplicateResult[duplicateField] = true;
  let duplicateQuery;
  const client = {
    async query(statement, params = []) {
      const sql = statement.trim();
      calls.push({ sql, params });
      if (['BEGIN', 'ROLLBACK'].includes(sql)) return { rows: [], rowCount: 0 };
      if (sql.includes('pg_advisory_xact_lock(61024731')) return { rows: [], rowCount: 1 };
      if (sql.includes("nextval('public.nexora_company_code_seq')")) {
        return { rows: [{ company_code: 'NXR-2026-000001' }], rowCount: 1 };
      }
      if (sql.includes('AS company_code_exists')) {
        duplicateQuery = { sql, params };
        return { rows: [duplicateResult], rowCount: 1 };
      }
      throw new Error(`Unexpected registration query: ${sql}`);
    },
    release() {}
  };
  t.mock.method(pool, 'connect', async () => client);

  await withServer(createApp(), async baseUrl => {
    const response = await fetch(`${baseUrl}/api/v1/super-admin/companies`, {
      method: 'POST',
      headers: {
        Cookie: 'nexora_super_admin_sid=mock-admin-session',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        companyName: 'Duplicate Company',
        businessType: 'Retail Business',
        companyCode: 'NX-DUPLICATE',
        registrationNumber: 'REG-UNIQUE-01',
        tinNumber: '1234567891',
        systemAdminFullName: 'Company Admin',
        systemAdminUsername: 'company-admin',
        systemAdminEmail: 'company-admin@example.test',
        initialPassword: 'SafePassword123!'
      })
    });
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, new RegExp(expectedMessage, 'i'));
  });

  assert.ok(calls.some(call => call.sql.includes('pg_advisory_xact_lock(61024731')));
  assert.ok(calls.some(call => call.sql === 'ROLLBACK'));
  assert.equal(calls.some(call => call.sql.startsWith('INSERT INTO public.companies')), false);
  assert.deepEqual(duplicateQuery.params, ['NXR-2026-000001', 'REG-UNIQUE-01', '1234567891']);
  assert.match(duplicateQuery.sql, /registration_number/);
  assert.match(duplicateQuery.sql, /tin_number/);
}

test('branch insertion failure rolls back the company and administrator registration', async t => {
  mockAuthentication(t);
  const calls = [];
  const client = {
    async query(statement, params = []) {
      const sql = statement.trim();
      calls.push({ sql, params });
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [], rowCount: 0 };
      if (sql.includes('pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
      if (sql.includes("nextval('public.nexora_company_code_seq')")) {
        return { rows: [{ company_code: 'NXR-2026-000002' }], rowCount: 1 };
      }
      if (sql.includes('AS company_code_exists')) {
        return { rows: [{ company_code_exists: false, registration_number_exists: false, tin_number_exists: false }], rowCount: 1 };
      }
      if (sql.includes('AS username_exists')) {
        return { rows: [{ username_exists: false, email_exists: false }], rowCount: 1 };
      }
      if (sql.startsWith('SELECT r.id,r.company_id,r.role_name,r.description')) {
        return { rows: [{ id: 'role-template', company_id: 'template-company', role_name: 'Company Administrator', description: 'Template' }], rowCount: 1 };
      }
      if (sql.includes('SELECT 1 FROM public.companies WHERE verification_code_hash=$1')) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.startsWith('INSERT INTO public.companies')) {
        return { rows: [{ id: companyId, company_code: 'NXR-2026-000002', company_name: 'Rollback Company', status: 'ACTIVE', subscription_status: 'TRIAL' }], rowCount: 1 };
      }
      if (sql.startsWith('INSERT INTO public.branches')) {
        throw new Error('mock branch insert failure');
      }
      throw new Error(`Unexpected rollback test query: ${sql}`);
    },
    release() {}
  };
  t.mock.method(pool, 'connect', async () => client);

  await withServer(createApp(), async baseUrl => {
    const response = await fetch(`${baseUrl}/api/v1/super-admin/companies`, {
      method: 'POST',
      headers: {
        Cookie: 'nexora_super_admin_sid=mock-admin-session',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        companyName: 'Rollback Company',
        businessType: 'Retail Business',
        registrationNumber: 'REG-ROLLBACK',
        tinNumber: '1234567892',
        systemAdminFullName: 'Rollback Admin',
        systemAdminUsername: 'rollback-admin',
        systemAdminEmail: 'rollback@example.test',
        initialPassword: 'SafePassword123!'
      })
    });
    assert.equal(response.status, 500);
  });

  assert.ok(calls.some(call => call.sql.startsWith('INSERT INTO public.companies')));
  assert.ok(calls.some(call => call.sql === 'ROLLBACK'));
  assert.equal(calls.some(call => call.sql === 'COMMIT'), false);
});

test('company registration rejects duplicate company codes under the registration lock', async t => {
  await assertDuplicateRegistration(t, 'company_code_exists', 'company code');
});

test('company registration rejects duplicate registration numbers', async t => {
  await assertDuplicateRegistration(t, 'registration_number_exists', 'registration number');
});

test('company registration rejects duplicate TINs', async t => {
  await assertDuplicateRegistration(t, 'tin_number_exists', 'TIN number');
});

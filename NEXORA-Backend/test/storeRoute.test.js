import test from 'node:test';
import assert from 'node:assert/strict';

test('store route permission aliases are separated', async () => {
  const { storePermissionAliases } = await import('../src/services/storeOperations.js');
  assert.deepEqual(storePermissionAliases.read, ['misc-store.read']);
  assert.deepEqual(storePermissionAliases.create, ['misc-store.create']);
  assert.deepEqual(storePermissionAliases.update, ['misc-store.update']);
});

test('store permission middleware scopes its check to the authenticated membership', async () => {
  const { createStorePermissionMiddleware } = await import('../src/routes/erpParties.js');
  let queryParams;
  let statusCode;
  let nextCalled = false;
  const requirePermission = createStorePermissionMiddleware(async (sql, params) => {
    assert.match(sql, /mr\.company_id=\$1 AND mr\.membership_id=\$2/);
    queryParams = params;
    return { rowCount: 0 };
  });
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json() {
      return this;
    }
  };

  await requirePermission(['misc-store.read'])({
    companyAuth: { company_id: 'company-a', membership_id: 'membership-a' }
  }, response, () => {
    nextCalled = true;
  });

  assert.deepEqual(queryParams, ['company-a', 'membership-a', ['misc-store.read']]);
  assert.equal(statusCode, 403);
  assert.equal(nextCalled, false);
});

test('cross-company store update guard uses company and store identifiers', async () => {
  const { updateStoreTransaction } = await import('../src/services/storeOperations.js');
  const queries = [];
  const client = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes('SELECT * FROM public.erp_stores')) return { rowCount: 0, rows: [] };
      return { rowCount: 0, rows: [] };
    },
    release() {}
  };
  await assert.rejects(updateStoreTransaction({
    async connect() { return client; }
  }, {
    companyId: 'company-a',
    membershipId: 'member-a',
    storeId: 'store-b',
    code: 'S-B',
    name: 'Store B',
    data: {},
    status: 'ACTIVE',
    req: {}
  }), /Store not found/);
  const lookup = queries.find(item => item.sql.includes('SELECT * FROM public.erp_stores'));
  assert.deepEqual(lookup.params, ['company-a', 'store-b']);
});

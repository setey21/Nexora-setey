import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStoreTransaction,
  storePermissionAliases,
  updateStoreTransaction
} from '../src/services/storeOperations.js';

function mockPool(client) {
  return { async connect() { return client; } };
}

function mockConcurrentStorePool() {
  let highestCode = 0n;
  let lockTail = Promise.resolve();
  const inserted = [];
  const lockCompanies = [];

  return {
    inserted,
    lockCompanies,
    async connect() {
      let releaseLock;
      return {
        async query(sql, params = []) {
          if (sql === 'BEGIN') return { rowCount: 0, rows: [] };
          if (sql.includes('pg_advisory_xact_lock')) {
            lockCompanies.push(params[0]);
            const previous = lockTail;
            let unlock;
            lockTail = new Promise(resolve => { unlock = resolve; });
            await previous;
            releaseLock = unlock;
            return { rowCount: 1, rows: [] };
          }
          if (sql.includes('MAX(SUBSTRING(code FROM')) {
            assert.deepEqual(params, ['company-a']);
            return { rowCount: 1, rows: [{ max_code: highestCode.toString() }] };
          }
          if (sql.includes('INSERT INTO public.erp_stores')) {
            const [companyId, code, name, data, status] = params;
            highestCode = BigInt(code.slice(code.lastIndexOf('-') + 1));
            inserted.push({ companyId, code });
            return {
              rowCount: 1,
              rows: [{ id: `store-${code}`, company_id: companyId, code, name, data, status }]
            };
          }
          if (sql.includes('INSERT INTO public.company_audit_logs')) {
            return { rowCount: 1, rows: [] };
          }
          if (sql === 'COMMIT' || sql === 'ROLLBACK') {
            releaseLock?.();
            releaseLock = null;
            return { rowCount: 0, rows: [] };
          }
          return { rowCount: 1, rows: [] };
        },
        release() {}
      };
    }
  };
}

test('store permission aliases use narrow module permissions', () => {
  assert.deepEqual(storePermissionAliases.read, ['misc-store.read']);
  assert.deepEqual(storePermissionAliases.create, ['misc-store.create']);
  assert.deepEqual(storePermissionAliases.update, ['misc-store.update']);
});

test('store audit failure rolls back store creation', async () => {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql.includes('INSERT INTO public.erp_stores')) {
        return { rowCount: 1, rows: [{ id: 'store-1', company_id: 'company-1', code: 'S-1', name: 'Store', status: 'ACTIVE' }] };
      }
      if (sql.includes('INSERT INTO public.company_audit_logs')) throw new Error('audit failed');
      return { rowCount: 1, rows: [] };
    },
    release() {}
  };
  await assert.rejects(createStoreTransaction(mockPool(client), {
    companyId: 'company-1', membershipId: 'member-1', code: 'S-1', name: 'Store',
    data: {}, status: 'ACTIVE', req: {}
  }), /audit failed/);
  assert.ok(calls.includes('ROLLBACK'));
  assert.ok(calls.some(sql => sql.includes('erp_stores')));
  assert.ok(!calls.some(sql => sql.includes('erp_stock_movements') || sql.includes('erp_stock_balances')));
});

test('concurrent generated store codes are serialized per authenticated company', async () => {
  const pool = mockConcurrentStorePool();
  const create = name => createStoreTransaction(pool, {
    companyId: 'company-a',
    membershipId: 'membership-a',
    code: 'STO-0001',
    name,
    data: {},
    status: 'ACTIVE',
    req: {}
  });

  const stores = await Promise.all([create('Store A'), create('Store B')]);

  assert.deepEqual(stores.map(store => store.code).sort(), ['STO-0001', 'STO-0002']);
  assert.deepEqual(pool.inserted.map(store => store.companyId), ['company-a', 'company-a']);
  assert.deepEqual(pool.lockCompanies, ['company-a', 'company-a']);
});

test('store audit failure rolls back store update and preserves deactivation record', async () => {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql.includes('SELECT * FROM public.erp_stores')) {
        return { rowCount: 1, rows: [{ id: 'store-1', company_id: 'company-1', code: 'S-1', name: 'Store', data: {}, status: 'ACTIVE' }] };
      }
      if (sql.includes('UPDATE public.erp_stores')) {
        return { rowCount: 1, rows: [{ id: 'store-1', company_id: 'company-1', code: 'S-1', name: 'Store', data: {}, status: 'INACTIVE' }] };
      }
      if (sql.includes('INSERT INTO public.company_audit_logs')) throw new Error('audit failed');
      return { rowCount: 1, rows: [] };
    },
    release() {}
  };
  await assert.rejects(updateStoreTransaction(mockPool(client), {
    companyId: 'company-1', membershipId: 'member-1', storeId: 'store-1',
    code: 'S-1', name: 'Store', data: {}, status: 'INACTIVE', req: {}
  }), /audit failed/);
  assert.ok(calls.includes('ROLLBACK'));
});

test('duplicate store code is returned as a database conflict', async () => {
  const client = {
    async query(sql) {
      if (sql.includes('INSERT INTO public.erp_stores')) {
        const error = new Error('duplicate');
        error.code = '23505';
        throw error;
      }
      return { rowCount: 1, rows: [] };
    },
    release() {}
  };
  await assert.rejects(createStoreTransaction(mockPool(client), {
    companyId: 'company-1', membershipId: 'member-1', code: 'S-1', name: 'Store',
    data: {}, status: 'ACTIVE', req: {}
  }), error => error.code === '23505');
});

test('company-scoped update query includes company and store identifiers', async () => {
  const queries = [];
  const client = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes('SELECT * FROM public.erp_stores')) {
        return { rowCount: 1, rows: [{ id: 'store-b', company_id: 'company-a', code: 'S-B', name: 'Store B', data: {}, status: 'ACTIVE' }] };
      }
      if (sql.includes('UPDATE public.erp_stores')) {
        return { rowCount: 1, rows: [{ id: 'store-b', company_id: 'company-a', code: 'S-B', name: 'Store B', data: {}, status: 'ACTIVE' }] };
      }
      return { rowCount: 1, rows: [] };
    },
    release() {}
  };
  await updateStoreTransaction(mockPool(client), {
    companyId: 'company-a', membershipId: 'member-1', storeId: 'store-b',
    code: 'S-B', name: 'Store B', data: {}, status: 'ACTIVE', req: {}
  });
  const scopedSelect = queries.find(({ sql }) => sql.includes('SELECT * FROM public.erp_stores'));
  assert.deepEqual(scopedSelect.params, ['company-a', 'store-b']);
});

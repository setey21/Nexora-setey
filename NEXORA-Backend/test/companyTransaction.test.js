import assert from 'node:assert/strict';
import test from 'node:test';
import {
  withTransaction,
  withCompanyReadOnlyTransaction,
  withCompanyTransaction
} from '../src/database/transaction.js';
import { hasCompanyPermission } from '../src/routes/company.js';

const companyId = '00000000-0000-4000-8000-000000000001';

function fakePool({ rollbackFailure = null, queryFailure = null } = {}) {
  const calls = [];
  const client = {
    async query(statement, params = []) {
      calls.push({ statement, params });
      if (statement === 'ROLLBACK' && rollbackFailure) throw rollbackFailure;
      if (statement === 'SELECT protected_data' && queryFailure) throw queryFailure;
      return { rowCount: 1, rows: [{ value: 'ok' }] };
    },
    release(error) {
      calls.push({ statement: 'RELEASE', error });
    }
  };
  return {
    calls,
    async connect() {
      calls.push({ statement: 'CONNECT' });
      return client;
    }
  };
}

test('company transaction sets tenant context and runs all work on one client', async () => {
  const databasePool = fakePool();
  let operationClient;

  const result = await withCompanyTransaction(companyId, async client => {
    operationClient = client;
    return client.query('SELECT protected_data');
  }, databasePool);

  assert.deepEqual(result, { rowCount: 1, rows: [{ value: 'ok' }] });
  assert.deepEqual(databasePool.calls.map(call => call.statement), [
    'CONNECT',
    'BEGIN',
    "SELECT set_config('app.current_company_id', $1::text, true)",
    'SELECT protected_data',
    'COMMIT',
    'RELEASE'
  ]);
  assert.deepEqual(databasePool.calls[2].params, [companyId]);
  assert.ok(operationClient);
});

test('company read-only transaction begins in read-only mode', async () => {
  const databasePool = fakePool();

  await withCompanyReadOnlyTransaction(companyId, async client => {
    await client.query('SELECT protected_data');
  }, databasePool);

  assert.equal(databasePool.calls[1].statement, 'BEGIN READ ONLY');
  assert.equal(databasePool.calls.at(-2).statement, 'COMMIT');
});

test('company transaction rolls back failed work and releases its client', async () => {
  const databasePool = fakePool();
  const failure = new Error('operation failed');

  await assert.rejects(
    withCompanyTransaction(companyId, async () => {
      throw failure;
    }, databasePool),
    error => error === failure
  );

  assert.deepEqual(databasePool.calls.map(call => call.statement), [
    'CONNECT',
    'BEGIN',
    "SELECT set_config('app.current_company_id', $1::text, true)",
    'ROLLBACK',
    'RELEASE'
  ]);
});

test('company transaction preserves both operation and rollback errors', async () => {
  const databasePool = fakePool({ rollbackFailure: new Error('rollback failed') });
  const operationFailure = new Error('operation failed');

  await assert.rejects(
    withCompanyTransaction(companyId, async () => {
      throw operationFailure;
    }, databasePool),
    error => error instanceof AggregateError
      && error.errors[0] === operationFailure
      && error.errors[1].message === 'rollback failed'
  );

  assert.equal(databasePool.calls.at(-1).statement, 'RELEASE');
  assert.equal(databasePool.calls.at(-1).error.message, 'rollback failed');
});

test('connection failures discard the checked-out client after rollback', async () => {
  const failure = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' });
  const databasePool = fakePool({ queryFailure: failure });

  await assert.rejects(
    withTransaction(async client => {
      await client.query('SELECT protected_data');
    }, databasePool),
    error => error === failure
  );

  assert.ok(databasePool.calls.some(call => call.statement === 'ROLLBACK'));
  assert.equal(databasePool.calls.at(-1).statement, 'RELEASE');
  assert.equal(databasePool.calls.at(-1).error, failure);
});

test('invalid company context is rejected before acquiring a client', async () => {
  const databasePool = fakePool();

  await assert.rejects(
    withCompanyTransaction('  ', async () => {}, databasePool),
    /verified company context/
  );
  assert.deepEqual(databasePool.calls, []);
});

test('company permission checks reuse the caller transaction client', async () => {
  const calls = [];
  const client = {
    async query(statement, params) {
      calls.push({ statement, params });
      return { rowCount: 1 };
    }
  };
  const req = {
    companyAuth: {
      company_id: companyId,
      membership_id: '00000000-0000-4000-8000-000000000002'
    }
  };

  assert.equal(await hasCompanyPermission(req, 'report-financial-position.view', client), true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].params, [
    companyId,
    req.companyAuth.membership_id,
    ['report-financial-position.view', 'report-financial-position.read']
  ]);
});

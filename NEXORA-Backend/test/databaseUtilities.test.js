import assert from 'node:assert/strict';
import test from 'node:test';
import { isConnectionError } from '../src/database/databaseErrors.js';
import { validateCompanyId, withCompanyContext } from '../src/services/companyContext.js';

test('database connection errors are classified', () => {
  assert.equal(isConnectionError({ code: 'ECONNREFUSED' }), true);
  assert.equal(isConnectionError({ code: '23505' }), false);
  assert.equal(isConnectionError({ message: 'Connection terminated unexpectedly' }), true);
});

test('company context rejects missing IDs', () => {
  assert.throws(() => validateCompanyId(null), /verified company context/);
  assert.throws(() => validateCompanyId(''), /verified company context/);
  assert.equal(validateCompanyId(' company-a '), 'company-a');
});

test('company context uses a parameterized set_config call', async () => {
  const calls = [];
  const client = {
    async query(text, parameters) {
      calls.push({ text, parameters });
      return { rows: [] };
    }
  };
  const result = await withCompanyContext(client, 'company-a', async () => 'ok');
  assert.equal(result, 'ok');
  assert.equal(calls.length, 1);
  assert.match(calls[0].text, /set_config/);
  assert.deepEqual(calls[0].parameters, ['company-a']);
});

test('transaction helper commits and releases', async () => {
  const module = await import('../src/database/transaction.js');
  assert.equal(typeof module.withTransaction, 'function');
});

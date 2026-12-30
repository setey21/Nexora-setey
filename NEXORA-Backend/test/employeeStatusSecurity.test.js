import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizePartyStatus, sanitizePartyData, synchronizePartyDataStatus } from '../src/services/partyData.js';

test('party status accepts only ACTIVE and INACTIVE canonical values', () => {
  assert.equal(normalizePartyStatus('ACTIVE'), 'ACTIVE');
  assert.equal(normalizePartyStatus('Inactive'), 'INACTIVE');
  assert.equal(normalizePartyStatus('IN'), 'INACTIVE');
  assert.throws(() => normalizePartyStatus('PENDING'), /Allowed values are ACTIVE and INACTIVE/);
});

test('party JSON never retains legacy plaintext password fields', () => {
  const cleaned = sanitizePartyData({
    name: 'Employee',
    password: 'secret',
    passwordHash: 'hash',
    accountPassword: 'secret',
    initialPassword: 'secret',
    confirmPassword: 'secret'
  });
  assert.deepEqual(cleaned, { name: 'Employee' });
});

test('party JSON status stays synchronized with top-level status', () => {
  assert.deepEqual(
    synchronizePartyDataStatus({ name: 'Employee', status: 'ACTIVE', password: 'secret' }, 'INACTIVE'),
    { name: 'Employee', status: 'INACTIVE' }
  );
});

test('status/password migration includes constraint, trigger and legacy key cleanup', async () => {
  const sql = await readFile(
    new URL('../database/migrations/PROPOSED_EMPLOYEE_STATUS_PASSWORD_SECURITY.sql', import.meta.url),
    'utf8'
  );
  assert.match(sql, /erp_parties_status_check/i);
  assert.match(sql, /CHECK\s*\(status IN \('ACTIVE', 'INACTIVE'\)\)/i);
  assert.match(sql, /CREATE TRIGGER normalize_erp_party_status_trigger/i);
  assert.match(sql, /-\s*'password'/i);
  assert.doesNotMatch(sql, /DROP TABLE|TRUNCATE|DELETE FROM public\.erp_parties/i);
});

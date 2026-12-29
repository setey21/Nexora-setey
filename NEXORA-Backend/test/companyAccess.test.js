import assert from 'node:assert/strict';
import test from 'node:test';
import { companyAccessFailure } from '../src/services/companyAccess.js';

const now = Date.parse('2026-01-01T00:00:00.000Z');
const activeCompany = {
  status: 'ACTIVE',
  subscription_status: 'ACTIVE',
  subscription_start_date: null,
  subscription_expiry_date: null
};

test('active and trial subscriptions permit an active company', () => {
  assert.equal(companyAccessFailure(activeCompany, now), null);
  assert.equal(companyAccessFailure({ ...activeCompany, subscription_status: 'TRIAL' }, now), null);
});

test('non-active platform states block company access', () => {
  for (const status of ['PENDING_REVIEW', 'SUSPENDED', 'INACTIVE']) {
    assert.equal(companyAccessFailure({ ...activeCompany, status }, now).code, 'COMPANY_ACCESS_BLOCKED');
  }
});

test('non-current subscription states block company access', () => {
  for (const subscriptionStatus of ['EXPIRED', 'CANCELLED', 'SUSPENDED']) {
    assert.equal(companyAccessFailure({ ...activeCompany, subscription_status: subscriptionStatus }, now).code, 'COMPANY_ACCESS_BLOCKED');
  }
});

test('subscription start and expiry boundaries are enforced', () => {
  assert.match(companyAccessFailure({
    ...activeCompany,
    subscription_start_date: '2026-01-01T00:00:01.000Z'
  }, now).error, /has not started/);
  assert.match(companyAccessFailure({
    ...activeCompany,
    subscription_expiry_date: '2026-01-01T00:00:00.000Z'
  }, now).error, /has expired/);
});

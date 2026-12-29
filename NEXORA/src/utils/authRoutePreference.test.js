import assert from 'node:assert/strict';
import test from 'node:test';
import { authTypeForLocation } from './authRoutePreference.js';

test('Super Admin paths use the separate Super Admin session endpoint', () => {
  assert.equal(authTypeForLocation('/super-admin/login'), 'SUPER_ADMIN');
  assert.equal(authTypeForLocation('/platform-control-portal'), 'SUPER_ADMIN');
  assert.equal(authTypeForLocation('/platform-control-portal/'), 'SUPER_ADMIN');
});

test('password recovery uses the account type in its query string', () => {
  assert.equal(authTypeForLocation('/forgot-password', '?accountType=SUPER_ADMIN'), 'SUPER_ADMIN');
  assert.equal(authTypeForLocation('/forgot-password', '?accountType=COMPANY_USER'), 'COMPANY_USER');
});

test('company routes continue to use company authentication', () => {
  assert.equal(authTypeForLocation('/login'), 'COMPANY_USER');
  assert.equal(authTypeForLocation('/dashboard'), 'COMPANY_USER');
});

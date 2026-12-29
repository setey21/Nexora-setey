import assert from 'node:assert/strict';
import test from 'node:test';
import { brevoConfigured } from '../src/services/email.js';

test('Brevo is not considered configured when required credentials are placeholders', () => {
  assert.equal(brevoConfigured({
    BREVO_SMTP_USER: 'smtp-login',
    BREVO_SMTP_PASSWORD: '<your Brevo SMTP key>'
  }), false);
  assert.equal(brevoConfigured({
    BREVO_SMTP_USER: 'replace-with-smtp-login',
    BREVO_SMTP_PASSWORD: 'replace-with-smtp-key'
  }), false);
  assert.equal(brevoConfigured({
    BREVO_SMTP_USER: 'smtp-login',
    BREVO_SMTP_PASSWORD: '   '
  }), false);
});

test('Brevo is configured when both credentials contain real values', () => {
  assert.equal(brevoConfigured({
    BREVO_SMTP_USER: 'smtp-login',
    BREVO_SMTP_PASSWORD: 'smtp-key-value'
  }), true);
});

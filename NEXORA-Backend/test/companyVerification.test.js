import assert from 'node:assert/strict';
import test from 'node:test';
import { generateUniqueVerificationCode } from '../src/services/companyVerification.js';

process.env.COMPANY_VERIFICATION_ENCRYPTION_KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

test('verification-code collision retries under a matching transaction advisory lock', async () => {
  const calls = [];
  let existenceChecks = 0;
  const executor = {
    async query(statement, params) {
      calls.push({ statement, params });
      if (statement.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
      existenceChecks += 1;
      return { rows: [], rowCount: existenceChecks === 1 ? 1 : 0 };
    }
  };

  const generated = await generateUniqueVerificationCode(executor);
  const locks = calls.filter(call => call.statement.startsWith('SELECT pg_advisory_xact_lock'));
  const checks = calls.filter(call => call.statement.startsWith('SELECT 1 FROM public.companies'));

  assert.match(generated.code, /^NXR-[A-Z2-9]{4}-[A-Z2-9]{4}-C[A-Z2-9]{3}$/);
  assert.equal(locks.length, 2);
  assert.equal(checks.length, 2);
  assert.equal(locks[0].params[1], checks[0].params[0]);
  assert.equal(locks[1].params[1], checks[1].params[0]);
  assert.notEqual(checks[0].params[0], checks[1].params[0]);
});

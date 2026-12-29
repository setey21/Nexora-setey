import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMPANY_BUSINESS_TYPES,
  generateCompanyCode,
  normalizeBusinessType,
  validateTin
} from '../src/services/companyRegistration.js';

test('Ethiopian TIN validation requires exactly 10 digits', () => {
  assert.deepEqual(validateTin('1234567890'), { valid: true, normalized: '1234567890' });
  assert.equal(validateTin(' 123-456-789 ').valid, false);
  assert.match(validateTin('').error, /required/);
});

test('TIN normalization strips separators before duplicate and storage checks', () => {
  assert.equal(validateTin('123 456 7890').normalized, '1234567890');
});

test('business types use one canonical backend list', () => {
  assert.equal(COMPANY_BUSINESS_TYPES.length, 15);
  assert.equal(normalizeBusinessType(' retail business '), 'Retail Business');
  assert.equal(normalizeBusinessType('Unknown Type'), null);
});

test('company codes are reserved through the PostgreSQL sequence and never from COUNT', async () => {
  let nextValue = 41;
  const calls = [];
  const executor = {
    async query(statement) {
      calls.push(statement);
      assert.match(statement, /nextval\('public\.nexora_company_code_seq'\)/);
      return { rows: [{ company_code: `NXR-2026-${String(nextValue).padStart(6, '0')}` }], rowCount: 1 };
    }
  };

  const first = await generateCompanyCode(executor);
  nextValue += 1;
  const second = await generateCompanyCode(executor);
  assert.equal(first, 'NXR-2026-000041');
  assert.equal(second, 'NXR-2026-000042');
  assert.equal(calls.some(statement => /COUNT\s*\(/i.test(statement)), false);
});

test('company-code format rejects an unsafe sequence result', async () => {
  await assert.rejects(
    generateCompanyCode({
      async query() {
        return { rows: [{ company_code: 'NX-CLIENT-CONTROLLED' }], rowCount: 1 };
      }
    }),
    /could not be generated safely/
  );
});

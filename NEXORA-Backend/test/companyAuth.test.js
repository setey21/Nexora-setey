import assert from 'node:assert/strict';
import test from 'node:test';
import { requireCompanyAuth } from '../src/middleware/companyAuth.js';

test('company authentication rejects a request without a session cookie before querying', async () => {
  let statusCode;
  let responseBody;
  let nextCalled = false;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    }
  };

  await requireCompanyAuth({ cookies: {} }, response, () => {
    nextCalled = true;
  });

  assert.equal(statusCode, 401);
  assert.deepEqual(responseBody, { error: 'Company authentication required.' });
  assert.equal(nextCalled, false);
});

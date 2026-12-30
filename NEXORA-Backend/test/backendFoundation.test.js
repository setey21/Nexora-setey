import assert from 'node:assert/strict';
import test from 'node:test';

process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.FRONTEND_ORIGIN = 'http://localhost:5173';
process.env.SESSION_SECRET = 'foundation-test-session-secret-at-least-32-characters';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://unused.invalid/neondb';
process.env.TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://unused.invalid/nexora-test';

const [{ createApp }, { validateEnvironment }, { noStoreDynamicApi }] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/env.js'),
  import('../src/middleware/dynamicApiCache.js')
]);

async function withServer(app, callback) {
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const address = server.address();
  try {
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('API starts and unknown routes are handled', async () => {
  const app = createApp({ queryFn: async () => ({}) });
  await withServer(app, async baseUrl => {
    const unknown = await fetch(`${baseUrl}/api/v1/not-configured`);
    assert.equal(unknown.status, 404);
  });
});

test('company API dynamic responses refuse conditional ETag caching', async () => {
  const express = (await import('express')).default;
  const app = express();
  app.use('/api/v1/company', noStoreDynamicApi);
  app.get('/api/v1/company/cache-test', (_req, res) => {
    res.json({ success: true, data: { companyId: 'company-a' } });
  });
  await withServer(app, async baseUrl => {
    const first = await fetch(`${baseUrl}/api/v1/company/cache-test`);
    assert.equal(first.status, 200);
    assert.match(first.headers.get('cache-control') || '', /no-store/);
    const etag = first.headers.get('etag');
    assert.ok(etag);

    const second = await fetch(`${baseUrl}/api/v1/company/cache-test`, {
      headers: { 'If-None-Match': etag }
    });
    assert.equal(second.status, 200);
    assert.equal((await second.json()).data.companyId, 'company-a');
  });
});

test('health endpoint reports database connected', async () => {
  const app = createApp({ queryFn: async () => ({}) });
  await withServer(app, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.database, 'connected');
    assert.equal(body.apiVersion, 'v1');
  });
});

test('health endpoint reports database unavailable', async () => {
  const app = createApp({
    queryFn: async () => { throw new Error('database unavailable'); }
  });
  await withServer(app, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.status, 'degraded');
    assert.equal(body.database, 'disconnected');
  });
});

test('centralized error handler does not expose internal text', async () => {
  const app = createApp({
    queryFn: async () => ({}),
    configureTestRoutes(testApp) {
      testApp.get('/foundation/error', () => {
        const error = new Error('private database detail');
        error.status = 418;
        throw error;
      });
    }
  });
  await withServer(app, async baseUrl => {
    const response = await fetch(`${baseUrl}/foundation/error`);
    assert.equal(response.status, 418);
    const body = await response.text();
    assert.doesNotMatch(body, /private database detail/);
  });
});

test('environment validation rejects missing test database', () => {
  assert.throws(
    () => validateEnvironment({
      NODE_ENV: 'test',
      PORT: '4000',
      DATABASE_URL: 'postgresql://production',
      SESSION_SECRET: 'foundation-test-session-secret-at-least-32-characters',
      FRONTEND_ORIGIN: 'http://localhost:5173'
    }),
    /TEST_DATABASE_URL/
  );
});

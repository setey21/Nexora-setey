import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { databaseConnectionConfig, databasePoolOptions } from '../src/config/db.js';
import {
  createPostgresConnectionConfig,
  normalizeVerifiedSslUrl,
  samePostgresTarget
} from '../src/config/postgresConnection.js';

test('legacy sslmode is normalized before parsing and retains explicit certificate validation', () => {
  const config = createPostgresConnectionConfig(
    'postgresql://user:password@db.example/neondb?sslmode=require'
  );
  const client = new pg.Client(config);

  assert.equal(config.sslmode, 'verify-full');
  assert.equal(client.connectionParameters.ssl.rejectUnauthorized, true);
  assert.equal(Object.hasOwn(config, 'connectionString'), false);
});

test('verified SSL mode remains verified and weaker input modes cannot disable TLS', () => {
  assert.match(
    normalizeVerifiedSslUrl('postgresql://db.example/neondb?sslmode=verify-full'),
    /sslmode=verify-full/
  );
  assert.match(
    normalizeVerifiedSslUrl('postgresql://db.example/neondb?sslmode=disable'),
    /sslmode=verify-full/
  );
});

test('invalid connection URLs fail without echoing input', () => {
  assert.throws(
    () => normalizeVerifiedSslUrl('not-a-url?password=private'),
    error => error.message === 'PostgreSQL connection URL is invalid.'
  );
});

test('test runtime URL cannot target the same database host and database as production', () => {
  assert.equal(
    samePostgresTarget(
      'postgresql://prod-user@db.example/neondb?sslmode=verify-full',
      'postgresql://test-user@db.example/neondb?sslmode=verify-full'
    ),
    true
  );
  assert.equal(
    samePostgresTarget(
      'postgresql://prod-user@prod.example/neondb?sslmode=verify-full',
      'postgresql://test-user@test.example/neondb?sslmode=verify-full'
    ),
    false
  );
});

test('test-mode pool configuration selects only the test URL and rejects production targets', () => {
  const productionUrl = 'postgresql://prod-user@prod.example/neondb?sslmode=require';
  const testUrl = 'postgresql://test-user@test.example/neondb?sslmode=require';
  const config = databaseConnectionConfig({
    NODE_ENV: 'test',
    DATABASE_URL: productionUrl,
    TEST_DATABASE_URL: testUrl
  });

  assert.equal(config.host, 'test.example');
  assert.equal(config.sslmode, 'verify-full');
  assert.equal(config.ssl.rejectUnauthorized, true);
  assert.throws(
    () => databaseConnectionConfig({
      NODE_ENV: 'test',
      DATABASE_URL: productionUrl
    }),
    /TEST_DATABASE_URL is required/
  );
  assert.throws(
    () => databaseConnectionConfig({
      NODE_ENV: 'test',
      DATABASE_URL: productionUrl,
      TEST_DATABASE_URL: 'postgresql://different-user@prod.example/neondb?sslmode=verify-full'
    }),
    /different database endpoint/
  );
});

test('production application pool prefers the dedicated company runtime URL', () => {
  const config = databaseConnectionConfig({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://owner@prod.example/neondb?sslmode=verify-full',
    COMPANY_DATABASE_URL: 'postgresql://nexora_company_app@app.example/neondb?sslmode=verify-full'
  });
  assert.equal(config.host, 'app.example');
  assert.equal(config.user, 'nexora_company_app');
});

test('application pool configuration bounds Neon connections and preserves verified SSL', () => {
  const options = databasePoolOptions({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://prod-user@prod.example/neondb?sslmode=require',
    TEST_DATABASE_URL: 'postgresql://test-user@test.example/neondb?sslmode=require'
  });

  assert.equal(options.host, 'test.example');
  assert.equal(options.max, 5);
  assert.equal(options.min, 0);
  assert.equal(options.connectionTimeoutMillis, 15000);
  assert.equal(options.idleTimeoutMillis, 30000);
  assert.equal(options.keepAlive, true);
  assert.equal(options.keepAliveInitialDelayMillis, 10000);
  assert.equal(options.maxLifetimeSeconds, 240);
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.equal(typeof options.verify, 'function');
});

test('application pool clears stale tenant and employee-registration context before use', async () => {
  const options = databasePoolOptions({
    DATABASE_URL: 'postgresql://app-user@app.example/neondb?sslmode=verify-full'
  });
  let initializedQuery;

  await new Promise((resolve, reject) => {
    options.verify({
      query(sql, callback) {
        initializedQuery = sql;
        callback(null);
      }
    }, error => error ? reject(error) : resolve());
  });

  assert.match(initializedQuery, /set_config\('app\.current_company_id', '', false\)/);
  assert.match(initializedQuery, /set_config\('app\.session_token_hash', '', false\)/);
  assert.match(initializedQuery, /set_config\('app\.employee_registration_user_id', '', false\)/);
  assert.match(initializedQuery, /set_config\('app\.employee_registration_employee_id', '', false\)/);
  assert.match(initializedQuery, /set_config\('app\.employee_registration_actor_membership_id', '', false\)/);
});

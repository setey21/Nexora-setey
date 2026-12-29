import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import pg from 'pg';
import { registerPoolErrorHandler } from '../src/database/poolErrorHandler.js';

class MockPgClient extends EventEmitter {
  constructor() {
    super();
    this._queryable = true;
    this._ending = false;
  }

  connect(callback) {
    process.nextTick(() => callback(null));
  }

  end(callback) {
    this._ending = true;
    this._queryable = false;
    process.nextTick(() => {
      this.emit('end');
      callback?.();
    });
  }
}

test('idle pool errors are logged safely with pool metrics and do not escape', () => {
  const pool = new EventEmitter();
  pool.totalCount = 3;
  pool.idleCount = 2;
  pool.waitingCount = 1;
  const entries = [];
  const logger = {
    warn: (...entry) => entries.push(['warn', ...entry]),
    error: (...entry) => entries.push(['error', ...entry])
  };
  registerPoolErrorHandler(pool, logger);
  const error = Object.assign(
    new Error('read ECONNRESET postgresql://name:password@db.example/neondb'),
    { code: 'ECONNRESET' }
  );

  assert.doesNotThrow(() => pool.emit('error', error, {}));
  assert.equal(entries.length, 1);
  assert.equal(entries[0][0], 'warn');
  assert.match(entries[0][1], /Pool discards the broken client/);
  assert.deepEqual(entries[0][2].pool, { total: 3, idle: 2, waiting: 1 });
  assert.match(entries[0][2].message, /\[redacted PostgreSQL URL\]/);
  assert.doesNotMatch(entries[0][2].message, /password@/);
});

test('pg Pool removes an idle reset client and creates a replacement', async () => {
  const pool = new pg.Pool({
    Client: MockPgClient,
    max: 1,
    idleTimeoutMillis: 30000
  });
  registerPoolErrorHandler(pool, { warn() {}, error() {} });
  const first = await pool.connect();
  first.release();
  const removed = new Promise(resolve => pool.once('remove', resolve));

  first.emit('error', Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }));
  await removed;
  assert.equal(pool.totalCount, 0);

  const replacement = await pool.connect();
  assert.notEqual(replacement, first);
  replacement.release();
  await pool.end();
});

test('non-reset pool errors are logged as errors', () => {
  const pool = new EventEmitter();
  const entries = [];
  const logger = {
    warn: (...entry) => entries.push(['warn', ...entry]),
    error: (...entry) => entries.push(['error', ...entry])
  };
  registerPoolErrorHandler(pool, logger);

  pool.emit('error', Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' }));

  assert.equal(entries[0][0], 'error');
  assert.equal(entries[0][2].code, 'ECONNREFUSED');
});

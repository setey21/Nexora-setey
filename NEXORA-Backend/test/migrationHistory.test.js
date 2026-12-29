import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MIGRATION_LOCK_KEY,
  MigrationHistoryError,
  createMigrationPlan,
  loadMigrationFiles,
  migrationChecksum,
  runPendingMigrations,
  unwrapExplicitTransaction,
  validateMigrationCatalog
} from '../scripts/migrationHistory.mjs';

function migration(version, statement = `SELECT ${version};`) {
  const filename = `${version}_sample.sql`;
  return {
    version,
    filename,
    sql: statement,
    checksum: migrationChecksum(statement),
    executableSql: unwrapExplicitTransaction(statement, filename)
  };
}

function historyFor(item, checksum = item.checksum) {
  return {
    version: item.version,
    filename: item.filename,
    checksum,
    applied_at: '2026-01-01T00:00:00.000Z',
    execution_time_ms: 1
  };
}

test('missing migration ledger is a hard stop', () => {
  assert.throws(
    () => createMigrationPlan([migration('006')], [], { ledgerPresent: false }),
    error => error instanceof MigrationHistoryError && error.code === 'MIGRATION_LEDGER_MISSING'
  );
});

test('observed schema baseline anchors ordering without claiming earlier migrations ran', () => {
  const baseline = migration('017');
  const next = migration('018');
  const target = migration('019');
  const plan = createMigrationPlan([baseline, next, target], [], {
    ledgerPresent: false,
    baselineVersion: '017'
  });
  assert.deepEqual(plan.applied, []);
  assert.deepEqual(plan.pending.map(item => item.version), ['018', '019']);
  assert.throws(
    () => createMigrationPlan([baseline, next, target], [historyFor(baseline)], {
      ledgerPresent: true,
      baselineVersion: '017'
    }),
    error => error.code === 'MIGRATION_HISTORY_BEFORE_BASELINE'
  );
});

test('baseline ledger is rejected unless the observed snapshot is validated', async () => {
  const client = { async query() { throw new Error('must not acquire lock'); } };
  await assert.rejects(
    runPendingMigrations(client, [migration('017'), migration('018')], {
      baselineVersion: '017'
    }),
    error => error.code === 'MIGRATION_BASELINE_UNVERIFIED'
  );
});

test('empty migration ledger is not treated as permission to run historical migrations', () => {
  assert.throws(
    () => createMigrationPlan([migration('006')], []),
    error => error instanceof MigrationHistoryError && error.code === 'MIGRATION_HISTORY_EMPTY'
  );
});

test('recorded migrations are not planned for duplicate execution', () => {
  const first = migration('006');
  const second = migration('007');
  const plan = createMigrationPlan([first, second], [historyFor(first)]);
  assert.deepEqual(plan.applied.map(item => item.version), ['006']);
  assert.deepEqual(plan.pending.map(item => item.version), ['007']);
  assert.throws(
    () => createMigrationPlan([first], [historyFor(first), historyFor(first)]),
    error => error.code === 'MIGRATION_HISTORY_DUPLICATE'
  );
});

test('checksum mismatches are rejected without repair', () => {
  const item = migration('006');
  assert.throws(
    () => createMigrationPlan([item], [historyFor(item, '0'.repeat(64))]),
    error => error.code === 'MIGRATION_CHECKSUM_MISMATCH'
  );
});

test('migration catalog order must be strictly increasing', () => {
  assert.throws(
    () => validateMigrationCatalog([migration('010'), migration('009')]),
    error => error.code === 'MIGRATION_CATALOG_ORDER_INVALID'
  );
});

test('later migration history cannot skip an earlier migration', () => {
  const first = migration('006');
  const second = migration('007');
  assert.throws(
    () => createMigrationPlan([first, second], [historyFor(second)]),
    error => error.code === 'MIGRATION_HISTORY_GAP'
  );
});

test('unknown migration history is rejected without automatic repair', () => {
  const item = migration('006');
  assert.throws(
    () => createMigrationPlan([item], [{
      ...historyFor(item),
      version: '999',
      filename: '999_unknown.sql'
    }]),
    error => error.code === 'MIGRATION_HISTORY_UNKNOWN'
  );
});

test('migration runner holds and releases its advisory lock around one transaction', async () => {
  const baseline = migration('006');
  const item = migration('007');
  const calls = [];
  const client = {
    async query(statement, params = []) {
      const sql = statement.trim();
      calls.push({ sql, params });
      if (sql.startsWith('SELECT pg_advisory_lock')) return { rows: [{}], rowCount: 1 };
      if (sql.startsWith('SELECT to_regclass')) return { rows: [{ ledger: 'nexora_migration_history' }], rowCount: 1 };
      if (sql.startsWith('SELECT version,filename,checksum')) {
        return { rows: [historyFor(baseline)], rowCount: 1 };
      }
      if (sql.startsWith('SELECT pg_advisory_unlock')) return { rows: [{ unlocked: true }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    }
  };

  const result = await runPendingMigrations(client, [baseline, item], { clock: (() => {
    let value = 0;
    return () => ++value;
  })() });

  assert.deepEqual(result.applied.map(applied => applied.version), ['007']);
  assert.equal(calls[0].params[0], MIGRATION_LOCK_KEY);
  assert.ok(calls[0].sql.startsWith('SELECT pg_advisory_lock'));
  assert.ok(calls.some(call => call.sql === 'BEGIN'));
  assert.ok(calls.some(call => call.sql.includes('INSERT INTO public.nexora_migration_history')));
  assert.ok(calls.some(call => call.sql === 'COMMIT'));
  assert.ok(calls[calls.length - 1].sql.startsWith('SELECT pg_advisory_unlock'));
});

test('single-migration execution cannot skip the next pending migration', async () => {
  const baseline = migration('006');
  const calls = [];
  const client = {
    async query(statement) {
      const sql = statement.trim();
      calls.push(sql);
      if (sql.startsWith('SELECT to_regclass')) return { rows: [{ ledger: 'nexora_migration_history' }], rowCount: 1 };
      if (sql.startsWith('SELECT version,filename,checksum')) {
        return { rows: [historyFor(baseline)], rowCount: 1 };
      }
      if (sql.startsWith('SELECT pg_advisory_unlock')) return { rows: [{ unlocked: true }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    }
  };

  await assert.rejects(
    runPendingMigrations(client, [baseline, migration('007'), migration('008')], { onlyVersion: '008' }),
    error => error.code === 'MIGRATION_ORDER_VIOLATION'
  );
  assert.equal(calls.includes('BEGIN'), false);
});

test('runner refuses missing ledger before starting any migration transaction', async () => {
  const calls = [];
  const client = {
    async query(statement) {
      const sql = statement.trim();
      calls.push(sql);
      if (sql.startsWith('SELECT pg_advisory_unlock')) return { rows: [{ unlocked: true }], rowCount: 1 };
      if (sql.startsWith('SELECT to_regclass')) return { rows: [{ ledger: null }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    }
  };

  await assert.rejects(
    runPendingMigrations(client, [migration('006')]),
    error => error.code === 'MIGRATION_LEDGER_MISSING'
  );
  assert.equal(calls.includes('BEGIN'), false);
  assert.equal(calls.some(sql => sql.startsWith('INSERT INTO public.nexora_migration_history')), false);
  assert.ok(calls[calls.length - 1].startsWith('SELECT pg_advisory_unlock'));
});

test('baseline ledger and first migration are created atomically, in order, through the requested version', async () => {
  const calls = [];
  const migrations = [
    migration('017'),
    migration('018', 'APPLY VERSION 018;'),
    migration('019', 'APPLY VERSION 019;'),
    migration('020', 'APPLY VERSION 020;')
  ];
  const client = {
    async query(statement) {
      const sql = statement.trim();
      calls.push(sql);
      if (sql.startsWith('SELECT pg_advisory_unlock')) return { rows: [{ unlocked: true }], rowCount: 1 };
      if (sql.startsWith('SELECT to_regclass')) return { rows: [{ ledger: null }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    }
  };
  const result = await runPendingMigrations(client, migrations, {
    baselineVersion: '017',
    throughVersion: '019',
    validateBaseline: async (_client, state) => {
      assert.equal(state.ledgerPresent, false);
      assert.equal(state.baselineVersion, '017');
    }
  });
  assert.deepEqual(result.applied.map(item => item.version), ['018', '019']);
  assert.equal(calls.filter(sql => sql.startsWith('CREATE TABLE public.nexora_migration_history')).length, 1);
  assert.ok(calls.indexOf('CREATE TABLE public.nexora_migration_history') < calls.indexOf('APPLY VERSION 018;'));
  assert.ok(calls.indexOf('APPLY VERSION 018;') < calls.indexOf('APPLY VERSION 019;'));
  assert.ok(!calls.includes('APPLY VERSION 020;'));
  assert.equal(calls.filter(sql => sql === 'COMMIT').length, 2);
});

test('a failed first post-baseline migration rolls the new ledger back with it', async () => {
  const calls = [];
  const client = {
    async query(statement) {
      const sql = statement.trim();
      calls.push(sql);
      if (sql.startsWith('SELECT to_regclass')) return { rows: [{ ledger: null }], rowCount: 1 };
      if (sql.startsWith('SELECT pg_advisory_unlock')) return { rows: [{ unlocked: true }], rowCount: 1 };
      if (sql === 'FAIL FIRST MIGRATION;') throw new Error('mock migration failure');
      return { rows: [], rowCount: 1 };
    }
  };
  await assert.rejects(runPendingMigrations(client, [
    migration('017'),
    migration('018', 'FAIL FIRST MIGRATION;')
  ], {
    baselineVersion: '017',
    validateBaseline: async () => {}
  }), /mock migration failure/);
  assert.ok(calls.some(sql => sql.startsWith('CREATE TABLE public.nexora_migration_history')));
  assert.ok(calls.includes('ROLLBACK'));
  assert.equal(calls.includes('COMMIT'), false);
  assert.equal(calls.some(sql => sql.startsWith('INSERT INTO public.nexora_migration_history')), false);
});

test('migration failure rolls back before releasing the migration lock', async () => {
  const baseline = migration('006');
  const item = migration('007', 'FAIL MIGRATION;');
  const calls = [];
  const client = {
    async query(statement) {
      const sql = statement.trim();
      calls.push(sql);
      if (sql.startsWith('SELECT to_regclass')) return { rows: [{ ledger: 'nexora_migration_history' }], rowCount: 1 };
      if (sql.startsWith('SELECT version,filename,checksum')) {
        return { rows: [historyFor(baseline)], rowCount: 1 };
      }
      if (sql.startsWith('SELECT pg_advisory_unlock')) return { rows: [{ unlocked: true }], rowCount: 1 };
      if (sql === 'FAIL MIGRATION;') throw new Error('mock migration failure');
      return { rows: [], rowCount: 1 };
    }
  };

  await assert.rejects(runPendingMigrations(client, [baseline, item]), /mock migration failure/);
  assert.ok(calls.indexOf('ROLLBACK') > calls.indexOf('BEGIN'));
  assert.ok(calls.indexOf('SELECT pg_advisory_unlock($1::bigint) AS unlocked') > calls.indexOf('ROLLBACK'));
});

test('only the explicit outer transaction wrapper is removed from a migration', () => {
  const source = 'BEGIN;\nCREATE TABLE example(id integer);\nCOMMIT;\n';
  assert.equal(
    unwrapExplicitTransaction(source, '014_wrapped.sql'),
    '\nCREATE TABLE example(id integer);'
  );
  assert.throws(
    () => unwrapExplicitTransaction('BEGIN;\nSELECT 1;', 'broken.sql'),
    error => error.code === 'MIGRATION_TRANSACTION_WRAPPER_INVALID'
  );
});

test('numbered migrations load in version order while unnumbered SQL stays out of the runner', async () => {
  const migrations = await loadMigrationFiles(fileURLToPath(new URL('../database/migrations/', import.meta.url)));
  assert.deepEqual(migrations.map(item => item.version), [
    '006','007','008','009','010','011','012','013','014','015','016','017','018','019','020'
  ]);
  const platformSettings = migrations.find(item => item.version === '014');
  assert.ok(platformSettings.sql.startsWith('BEGIN;'));
  assert.ok(!platformSettings.executableSql.trimStart().startsWith('BEGIN;'));
});

import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

export const MIGRATION_LEDGER = 'public.nexora_migration_history';
export const MIGRATION_LOCK_KEY = 7412345678901;
export const MIGRATION_LEDGER_DDL = `
  CREATE TABLE public.nexora_migration_history (
    version TEXT PRIMARY KEY,
    filename TEXT NOT NULL UNIQUE,
    checksum CHAR(64) NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
    applied_at TIMESTAMPTZ NOT NULL,
    execution_time_ms BIGINT CHECK (execution_time_ms IS NULL OR execution_time_ms >= 0)
  )
`;

export class MigrationHistoryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MigrationHistoryError';
    this.code = code;
  }
}

export function migrationChecksum(sql) {
  return createHash('sha256').update(sql, 'utf8').digest('hex');
}

export function unwrapExplicitTransaction(sql, filename) {
  const startsTransaction = /^\s*BEGIN\s*;/i.test(sql);
  const endsTransaction = /;\s*COMMIT\s*;\s*$/i.test(sql);
  if (startsTransaction !== endsTransaction) {
    throw new MigrationHistoryError(
      'MIGRATION_TRANSACTION_WRAPPER_INVALID',
      `${filename} has an incomplete explicit transaction wrapper.`
    );
  }
  if (!startsTransaction) return sql;

  return sql
    .replace(/^\s*BEGIN\s*;/i, '')
    .replace(/;\s*COMMIT\s*;\s*$/i, ';');
}

export async function loadMigrationFiles(directory) {
  const filenames = (await readdir(directory))
    .filter(filename => /^\d+_.+\.sql$/i.test(filename))
    .sort((left, right) => {
      const leftVersion = Number(left.match(/^(\d+)_/)[1]);
      const rightVersion = Number(right.match(/^(\d+)_/)[1]);
      return leftVersion - rightVersion || left.localeCompare(right);
    });

  const migrations = [];
  for (const filename of filenames) {
    const version = filename.match(/^(\d+)_/)[1];
    const sql = await readFile(join(directory, filename), 'utf8');
    migrations.push({
      version,
      filename,
      checksum: migrationChecksum(sql),
      sql,
      executableSql: unwrapExplicitTransaction(sql, filename)
    });
  }
  validateMigrationCatalog(migrations);
  return migrations;
}

export function validateMigrationCatalog(migrations) {
  const versions = new Set();
  const filenames = new Set();
  let previousVersion = -1;

  for (const migration of migrations) {
    if (!/^\d+$/.test(String(migration.version))
      || !/^\d+_.+\.sql$/i.test(migration.filename)
      || migration.filename.match(/^(\d+)_/)[1] !== String(migration.version)) {
      throw new MigrationHistoryError(
        'MIGRATION_CATALOG_INVALID',
        'Migration filename and version are invalid or inconsistent.'
      );
    }
    const numericVersion = Number(migration.version);
    if (versions.has(migration.version) || filenames.has(migration.filename)) {
      throw new MigrationHistoryError(
        'MIGRATION_CATALOG_DUPLICATE',
        `Duplicate migration version or filename: ${migration.version}.`
      );
    }
    if (numericVersion <= previousVersion) {
      throw new MigrationHistoryError(
        'MIGRATION_CATALOG_ORDER_INVALID',
        'Migration files are not in strictly increasing version order.'
      );
    }
    versions.add(migration.version);
    filenames.add(migration.filename);
    previousVersion = numericVersion;
  }
}

export function createMigrationPlan(migrations, historyRows, {
  ledgerPresent = true,
  baselineVersion
} = {}) {
  if (!ledgerPresent && baselineVersion === undefined) {
    throw new MigrationHistoryError(
      'MIGRATION_LEDGER_MISSING',
      'Migration ledger is missing. Reconcile existing schema and migration evidence before proceeding.'
    );
  }
  if (baselineVersion !== undefined
    && !migrations.some(migration => migration.version === String(baselineVersion))) {
    throw new MigrationHistoryError(
      'MIGRATION_BASELINE_INVALID',
      `Baseline version is not present in the migration catalog: ${baselineVersion}.`
    );
  }
  const orderedMigrations = baselineVersion === undefined
    ? migrations
    : migrations.filter(migration => Number(migration.version) > Number(baselineVersion));
  if (ledgerPresent && orderedMigrations.length && historyRows.length === 0) {
    throw new MigrationHistoryError(
      'MIGRATION_HISTORY_EMPTY',
      'Migration ledger has no verified baseline; automatic migration execution is refused.'
    );
  }
  if (!ledgerPresent && historyRows.length > 0) {
    throw new MigrationHistoryError(
      'MIGRATION_LEDGER_STATE_INCONSISTENT',
      'Migration history rows were supplied while the ledger is absent.'
    );
  }

  validateMigrationCatalog(migrations);
  const migrationsByVersion = new Map(migrations.map(migration => [migration.version, migration]));
  const rowsByVersion = new Map();
  const filenames = new Set();

  for (const row of historyRows) {
    const migration = migrationsByVersion.get(String(row.version));
    if (!migration || migration.filename !== row.filename) {
      throw new MigrationHistoryError(
        'MIGRATION_HISTORY_UNKNOWN',
        `Migration history contains an unknown version or filename: ${row.version}.`
      );
    }
    if (baselineVersion !== undefined
      && Number(migration.version) <= Number(baselineVersion)) {
      throw new MigrationHistoryError(
        'MIGRATION_HISTORY_BEFORE_BASELINE',
        `Migration history contains a version covered by the observed baseline: ${row.version}.`
      );
    }
    if (rowsByVersion.has(String(row.version)) || filenames.has(row.filename)) {
      throw new MigrationHistoryError(
        'MIGRATION_HISTORY_DUPLICATE',
        `Migration history contains a duplicate version or filename: ${row.version}.`
      );
    }
    if (String(row.checksum).toLowerCase() !== migration.checksum.toLowerCase()) {
      throw new MigrationHistoryError(
        'MIGRATION_CHECKSUM_MISMATCH',
        `Checksum mismatch for migration ${migration.filename}; automatic repair is refused.`
      );
    }
    rowsByVersion.set(String(row.version), row);
    filenames.add(row.filename);
  }

  let prefixLength = 0;
  while (prefixLength < orderedMigrations.length
    && rowsByVersion.has(orderedMigrations[prefixLength].version)) {
    prefixLength += 1;
  }
  if (prefixLength !== rowsByVersion.size) {
    throw new MigrationHistoryError(
      'MIGRATION_HISTORY_GAP',
      'Migration history is incomplete or out of order; automatic repair is refused.'
    );
  }

  return {
    applied: orderedMigrations.slice(0, prefixLength),
    pending: orderedMigrations.slice(prefixLength),
    baselineVersion
  };
}

export async function runPendingMigrations(client, migrations, {
  onlyVersion,
  throughVersion,
  baselineVersion,
  validateBaseline,
  clock = () => performance.now()
} = {}) {
  let lockAcquired = false;
  try {
    if (baselineVersion !== undefined && typeof validateBaseline !== 'function') {
      throw new MigrationHistoryError(
        'MIGRATION_BASELINE_UNVERIFIED',
        'An observed baseline must be validated before using it to plan migrations.'
      );
    }
    if (validateBaseline !== undefined && baselineVersion === undefined) {
      throw new MigrationHistoryError(
        'MIGRATION_BASELINE_INVALID',
        'Baseline validation requires an explicit observed baseline version.'
      );
    }
    if (onlyVersion !== undefined && throughVersion !== undefined) {
      throw new MigrationHistoryError(
        'MIGRATION_SELECTION_INVALID',
        'Specify either onlyVersion or throughVersion, not both.'
      );
    }
    await client.query('SELECT pg_advisory_lock($1::bigint)', [MIGRATION_LOCK_KEY]);
    lockAcquired = true;

    const ledgerResult = await client.query(
      'SELECT to_regclass($1) AS ledger',
      [MIGRATION_LEDGER]
    );
    let ledgerPresent = Boolean(ledgerResult.rows[0]?.ledger);
    if (baselineVersion !== undefined) {
      await validateBaseline(client, { ledgerPresent, migrations, baselineVersion });
    }
    const historyResult = ledgerPresent
      ? await client.query(`
          SELECT version,filename,checksum,applied_at,execution_time_ms
          FROM ${MIGRATION_LEDGER}
          ORDER BY version
        `)
      : { rows: [] };
    const plan = createMigrationPlan(migrations, historyResult.rows, {
      ledgerPresent,
      baselineVersion
    });

    let pending = plan.pending;
    if (onlyVersion !== undefined) {
      const target = migrations.find(migration => migration.version === String(onlyVersion));
      if (!target) {
        throw new MigrationHistoryError(
          'MIGRATION_VERSION_UNKNOWN',
          `Requested migration version is not present: ${onlyVersion}.`
        );
      }
      if (plan.applied.some(migration => migration.version === target.version)) {
        pending = [];
      } else if (plan.pending[0]?.version !== target.version) {
        throw new MigrationHistoryError(
          'MIGRATION_ORDER_VIOLATION',
          `Migration ${target.filename} is not the next unapplied migration.`
        );
      } else {
        pending = [target];
      }
    }
    if (throughVersion !== undefined) {
      const target = migrations.find(migration => migration.version === String(throughVersion));
      if (!target) {
        throw new MigrationHistoryError(
          'MIGRATION_VERSION_UNKNOWN',
          `Requested migration version is not present: ${throughVersion}.`
        );
      }
      if (baselineVersion !== undefined
        && Number(target.version) <= Number(baselineVersion)) {
        throw new MigrationHistoryError(
          'MIGRATION_ORDER_VIOLATION',
          `Requested migration ${throughVersion} is covered by the observed baseline.`
        );
      }
      if (plan.applied.some(migration => migration.version === target.version)) {
        pending = [];
      } else {
        const targetIndex = plan.pending.findIndex(migration => migration.version === target.version);
        if (targetIndex < 0) {
          throw new MigrationHistoryError(
            'MIGRATION_ORDER_VIOLATION',
            `Migration ${target.filename} is not in the pending migration sequence.`
          );
        }
        pending = plan.pending.slice(0, targetIndex + 1);
      }
    }

    const appliedNow = [];
    for (const migration of pending) {
      const startedAt = clock();
      await client.query('BEGIN');
      try {
        if (!ledgerPresent) await client.query(MIGRATION_LEDGER_DDL);
        await client.query(migration.executableSql ?? unwrapExplicitTransaction(migration.sql, migration.filename));
        const executionTimeMs = Math.max(0, Math.round(clock() - startedAt));
        await client.query(`
          INSERT INTO ${MIGRATION_LEDGER}
            (version,filename,checksum,applied_at,execution_time_ms)
          VALUES ($1,$2,$3,NOW(),$4)
        `, [migration.version, migration.filename, migration.checksum, executionTimeMs]);
        await client.query('COMMIT');
        ledgerPresent = true;
        appliedNow.push(migration);
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          throw new AggregateError(
            [error, rollbackError],
            `Migration ${migration.filename} failed and its transaction could not be rolled back.`,
            { cause: error }
          );
        }
        throw error;
      }
    }
    return { applied: appliedNow, alreadyApplied: plan.applied.length };
  } finally {
    if (lockAcquired) {
      const unlockResult = await client.query(
        'SELECT pg_advisory_unlock($1::bigint) AS unlocked',
        [MIGRATION_LOCK_KEY]
      );
      if (unlockResult.rows[0]?.unlocked !== true) {
        throw new MigrationHistoryError(
          'MIGRATION_LOCK_RELEASE_FAILED',
          'Could not confirm release of the migration lock.'
        );
      }
    }
  }
}

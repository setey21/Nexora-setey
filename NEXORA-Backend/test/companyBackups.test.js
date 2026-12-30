import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import {
  COMPANY_BACKUP_TABLES,
  COMPANY_BACKUP_TABLE_GROUPS,
  companyBackupChecksumMatches,
  companyBackupShapeError,
  createCompanyBackupsRouter
} from '../src/routes/companyBackups.js';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://production.invalid/neondb';
process.env.TEST_DATABASE_URL = 'postgresql://test.invalid/nexora_test';
const { createApp } = await import('../src/app.js');

const companyA = {
  company_id: 'company-a',
  membership_id: 'membership-a',
  company_code: 'A',
  company_name: 'Company A'
};

function emptyBackup(companyId = companyA.company_id) {
  return {
    format: 'NEXORA_COMPANY_BACKUP',
    version: 2,
    company: { id: companyId, code: 'A', name: 'Company A' },
    createdAt: '2026-01-01T00:00:00.000Z',
    data: Object.fromEntries(COMPANY_BACKUP_TABLES.map(table => [table, []]))
  };
}

function createMockPool({
  backupCompanyId = companyA.company_id,
  failRestoreInsert = false,
  useMigrationTableNames = false,
  missingTable = null,
  foreignKeys = []
} = {}) {
  const calls = [];
  const state = { backup: null, checksum: null, rollbackCount: 0, releaseCount: 0 };

  const client = {
    async query(text, params = []) {
      calls.push({ text, params });
      if (/^(BEGIN|COMMIT)/.test(text)) return { rows: [], rowCount: 0 };
      if (text === 'ROLLBACK') {
        state.rollbackCount += 1;
        return { rows: [], rowCount: 0 };
      }
      if (text.includes("set_config('app.current_company_id'")) return { rows: [], rowCount: 1 };
      if (text.includes('information_schema.tables')) {
        return {
          rows: COMPANY_BACKUP_TABLE_GROUPS.map(group =>
            group[useMigrationTableNames && group.length > 1 ? 1 : 0]
          ).filter(table_name => table_name !== missingTable).map(table_name => ({ table_name })),
          rowCount: COMPANY_BACKUP_TABLE_GROUPS.length - (missingTable ? 1 : 0)
        };
      }
      if (text.includes('information_schema.columns')) {
        const tables = params[0];
        return {
          rows: tables.flatMap(table => [
            { table_name: table, column_name: 'id' },
            { table_name: table, column_name: 'company_id' },
            ...(table === 'erp_items' || table === 'erp_item'
              ? [{ table_name: table, column_name: 'name' }]
              : []),
            ...(table === 'erp_document_lines' ? [{ table_name: table, column_name: 'document_id' }] : [])
          ]),
          rowCount: tables.length * 2
            + (tables.includes('erp_items') || tables.includes('erp_item') ? 1 : 0)
            + (tables.includes('erp_document_lines') ? 1 : 0)
        };
      }
      if (text.includes('SUM(pg_column_size(to_jsonb(t)))')) {
        return { rows: [{ row_bytes: '0', row_count: '0' }], rowCount: 1 };
      }
      if (text.startsWith('SELECT * FROM public."')) return { rows: [], rowCount: 0 };
      if (text.includes('INSERT INTO public.company_backup_jobs')) {
        state.backup = JSON.parse(params[4]);
        state.checksum = params[3];
        return {
          rows: [{
            id: 'backup-a',
            backup_type: 'FULL',
            status: 'COMPLETED',
            storage_provider: 'DATABASE',
            file_size_bytes: params[2],
            checksum_sha256: params[3],
            created_at: '2026-01-01T00:00:00.000Z'
          }],
          rowCount: 1
        };
      }
      if (text.includes('FROM public.company_backup_jobs')) {
        if (params[1] !== backupCompanyId || !state.backup) return { rows: [], rowCount: 0 };
        if (text.includes('backup_payload')) {
          return {
            rows: [{
              id: 'backup-a',
              backup_type: 'FULL',
              status: 'COMPLETED',
              file_size_bytes: 100,
              checksum_sha256: state.checksum,
              completed_at: '2026-01-01T00:00:00.000Z',
              backup_payload: state.backup
            }],
            rowCount: 1
          };
        }
        return { rows: [], rowCount: 0 };
      }
      if (text.includes('SELECT id FROM public.companies')) return { rows: [{ id: companyA.company_id }], rowCount: 1 };
      if (text.includes('FROM pg_constraint constraint_row')) return { rows: foreignKeys, rowCount: foreignKeys.length };
      if (text.startsWith('DELETE FROM public.')) return { rows: [], rowCount: 1 };
      if (text.startsWith('INSERT INTO public."')) {
        if (failRestoreInsert && /"erp_items?"/.test(text)) {
          const error = new Error('simulated foreign key violation');
          error.code = '23503';
          throw error;
        }
        return { rows: [{ id: params[0] }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release() {
      state.releaseCount += 1;
    }
  };
  return {
    calls,
    state,
    pool: { connect: async () => client }
  };
}

function createTestApp({ pool, permissionAllowed = true } = {}) {
  const app = express();
  app.use(express.json({ limit: '20mb' }));
  app.use('/api/v1/company', (req, res, next) => {
    if (req.header('x-test-company-id') !== companyA.company_id) {
      return res.status(401).json({ error: 'Company authentication required.' });
    }
    req.companyAuth = companyA;
    return next();
  });
  app.use('/api/v1/company', createCompanyBackupsRouter({
    pool,
    permission: () => (req, res, next) => permissionAllowed
      ? next()
      : res.status(403).json({ error: 'Permission denied.' })
  }));
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({
    error: error.publicMessage || 'Unexpected server error.'
  }));
  return app;
}

async function withServer(app, callback) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object', 'Test server did not expose a TCP address.');
  assert.ok(Number.isInteger(address.port) && address.port > 0, 'Test server returned an invalid port.');
  try {
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  }
}

async function fetchLoopback(url, options) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await fetch(url, options);
    } catch (error) {
      lastError = error;
      if (error?.cause?.code !== 'BAD_PORT' && !String(error?.cause?.message || '').includes('bad port')) {
        throw error;
      }
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 10 * attempt));
    }
  }
  throw lastError;
}

test('backup validator rejects unsupported versions and another company identity', () => {
  assert.match(companyBackupShapeError({ format: 'NEXORA_COMPANY_BACKUP', version: 99 }, companyA.company_id), /supported/);
  assert.match(companyBackupShapeError({
    format: 'NEXORA_COMPANY_BACKUP',
    version: 2,
    company: { id: 'company-b' }
  }, companyA.company_id), /different company/);
  const mixedTenantBackup = emptyBackup();
  mixedTenantBackup.data.erp_item.push({ id: 'item-b', company_id: 'company-b' });
  assert.match(companyBackupShapeError(mixedTenantBackup, companyA.company_id), /belong to another company/);
});

test('backup checksum detects payload changes', () => {
  const backup = emptyBackup();
  assert.equal(companyBackupShapeError(backup, companyA.company_id), null);
  const modified = { ...backup, checksum_sha256: '0'.repeat(64) };
  assert.equal(companyBackupChecksumMatches(modified, modified.checksum_sha256), false);
  assert.match(companyBackupShapeError(modified, companyA.company_id), /integrity/);
});

test('backup routes reject an unauthenticated request before database access', async () => {
  const mock = createMockPool();
  await withServer(createTestApp({ pool: mock.pool }), async baseUrl => {
    const response = await fetchLoopback(`${baseUrl}/api/v1/company/backups`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'Company authentication required.');
  });
  assert.equal(mock.calls.length, 0);
});

test('mounted company backup API returns the real authentication error without a session cookie', async () => {
  await withServer(createApp(), async baseUrl => {
    const response = await fetchLoopback(`${baseUrl}/api/v1/company/backups`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'Company authentication required.');
  });
});

test('backup CORS preflight allows creation and exposes the download filename header', async () => {
  await withServer(createApp(), async baseUrl => {
    const response = await fetchLoopback(`${baseUrl}/api/v1/company/backups`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,x-csrf-token'
      }
    });
    assert.equal(response.status, 204);
    assert.match(response.headers.get('access-control-allow-methods'), /POST/);
    assert.match(response.headers.get('access-control-expose-headers'), /Content-Disposition/i);
  });
});

test('backup routes enforce server-side permission checks', async () => {
  const mock = createMockPool();
  await withServer(createTestApp({ pool: mock.pool, permissionAllowed: false }), async baseUrl => {
    const response = await fetchLoopback(`${baseUrl}/api/v1/company/backups`, {
      headers: { 'x-test-company-id': companyA.company_id }
    });
    assert.equal(response.status, 403);
  });
  assert.equal(mock.calls.length, 0);
});

test('creation writes a verified company-scoped backup and download returns a file', async () => {
  const mock = createMockPool();
  await withServer(createTestApp({ pool: mock.pool }), async baseUrl => {
    const createdResponse = await fetchLoopback(`${baseUrl}/api/v1/company/backups`, {
      method: 'POST',
      headers: {
        'x-test-company-id': companyA.company_id,
        'content-type': 'application/json'
      },
      body: '{}'
    });
    assert.equal(createdResponse.status, 201);
    assert.equal((await createdResponse.json()).item.id, 'backup-a');
    assert.ok(mock.calls.some(call => call.text.includes("set_config('app.current_company_id'")));
    const exportedRowQueries = mock.calls.filter(call => call.text.startsWith('SELECT * FROM public.'));
    assert.ok(exportedRowQueries.length > 0);
    assert.ok(exportedRowQueries.every(call =>
      call.text.includes('WHERE company_id=$1') && call.params[0] === companyA.company_id
    ));
    assert.equal(mock.state.backup.version, 2);
    assert.equal(companyBackupShapeError(mock.state.backup, companyA.company_id), null);

    const downloadResponse = await fetchLoopback(`${baseUrl}/api/v1/company/backups/backup-a/download`, {
      headers: { 'x-test-company-id': companyA.company_id }
    });
    assert.equal(downloadResponse.status, 200);
    assert.match(downloadResponse.headers.get('content-type'), /application\/json/);
    assert.match(downloadResponse.headers.get('content-disposition'), /attachment/);
    const downloaded = await downloadResponse.json();
    assert.equal(downloaded.company.id, companyA.company_id);
    assert.equal(companyBackupChecksumMatches(downloaded, downloaded.checksum_sha256), true);
  });
});

test('creation fails closed when the database schema is missing a required backup table', async () => {
  const mock = createMockPool({ missingTable: 'erp_item' });
  await withServer(createTestApp({ pool: mock.pool }), async baseUrl => {
    const response = await fetchLoopback(`${baseUrl}/api/v1/company/backups`, {
      method: 'POST',
      headers: {
        'x-test-company-id': companyA.company_id,
        'content-type': 'application/json'
      },
      body: '{}'
    });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /schema does not match/);
  });
  assert.equal(mock.calls.some(call => call.text.includes('INSERT INTO public.company_backup_jobs')), false);
});

test('creation resolves the recognized migration-era table name variants', async () => {
  const mock = createMockPool({ useMigrationTableNames: true });
  await withServer(createTestApp({ pool: mock.pool }), async baseUrl => {
    const response = await fetchLoopback(`${baseUrl}/api/v1/company/backups`, {
      method: 'POST',
      headers: {
        'x-test-company-id': companyA.company_id,
        'content-type': 'application/json'
      },
      body: '{}'
    });
    assert.equal(response.status, 201);
    assert.ok(Object.hasOwn(mock.state.backup.data, 'erp_bank_accounts'));
    assert.ok(Object.hasOwn(mock.state.backup.data, 'erp_documents'));
    assert.ok(!Object.hasOwn(mock.state.backup.data, 'erp_bank_account'));
  });
});

test('company A cannot download company B backup', async () => {
  const mock = createMockPool({ backupCompanyId: 'company-b' });
  mock.state.backup = emptyBackup('company-b');
  await withServer(createTestApp({ pool: mock.pool }), async baseUrl => {
    const response = await fetchLoopback(`${baseUrl}/api/v1/company/backups/backup-b/download`, {
      headers: { 'x-test-company-id': companyA.company_id }
    });
    assert.equal(response.status, 404);
  });
  const scopedLookup = mock.calls.find(call => call.text.includes('FROM public.company_backup_jobs'));
  assert.equal(scopedLookup.params[1], companyA.company_id);
});

test('failed restore rolls back and reports a conflict', async () => {
  const mock = createMockPool({ failRestoreInsert: true });
  const backup = emptyBackup();
  backup.data.erp_item.push({ id: 'item-a', company_id: companyA.company_id, name: 'Item A' });
  await withServer(createTestApp({ pool: mock.pool }), async baseUrl => {
    const response = await fetchLoopback(`${baseUrl}/api/v1/company/backups/restore`, {
      method: 'POST',
      headers: {
        'x-test-company-id': companyA.company_id,
        'content-type': 'application/json'
      },
      body: JSON.stringify(backup)
    });
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /No changes were applied/);
  });
  assert.equal(mock.state.rollbackCount, 1);
  assert.equal(mock.state.releaseCount, 1);
});

test('restore rejects child references missing from its same-company parent snapshot', async () => {
  const mock = createMockPool({
    foreignKeys: [{
      child_table: 'erp_document_lines',
      parent_schema: 'public',
      parent_table: 'erp_document',
      child_columns: ['document_id'],
      parent_columns: ['id'],
      parent_has_company_id: true
    }]
  });
  const backup = emptyBackup();
  backup.data.erp_document_lines.push({
    id: 'line-a',
    company_id: companyA.company_id,
    document_id: 'document-from-another-company'
  });
  await withServer(createTestApp({ pool: mock.pool }), async baseUrl => {
    const response = await fetchLoopback(`${baseUrl}/api/v1/company/backups/restore`, {
      method: 'POST',
      headers: {
        'x-test-company-id': companyA.company_id,
        'content-type': 'application/json'
      },
      body: JSON.stringify(backup)
    });
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /reference outside this company's backup/);
  });
  assert.equal(mock.state.rollbackCount, 1);
  assert.equal(mock.calls.some(call => call.text.startsWith('DELETE FROM public.')), false);
});

test('restore rejects unsupported backup versions before opening a database transaction', async () => {
  const mock = createMockPool();
  await withServer(createTestApp({ pool: mock.pool }), async baseUrl => {
    const response = await fetchLoopback(`${baseUrl}/api/v1/company/backups/restore`, {
      method: 'POST',
      headers: {
        'x-test-company-id': companyA.company_id,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ format: 'NEXORA_COMPANY_BACKUP', version: 999 })
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /supported/);
  });
  assert.equal(mock.calls.length, 0);
});

test('successful restore commits under the authenticated company context', async () => {
  const mock = createMockPool();
  await withServer(createTestApp({ pool: mock.pool }), async baseUrl => {
    const response = await fetchLoopback(`${baseUrl}/api/v1/company/backups/restore`, {
      method: 'POST',
      headers: {
        'x-test-company-id': companyA.company_id,
        'content-type': 'application/json'
      },
      body: JSON.stringify(emptyBackup())
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).restoredRecords, 0);
  });
  assert.ok(mock.calls.some(call => call.text === 'COMMIT'));
  assert.ok(mock.calls.some(call => call.text.includes("set_config('app.current_company_id'")));
});

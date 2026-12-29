import crypto from 'node:crypto';
import { Router } from 'express';

export const LEGACY_COMPANY_BACKUP_TABLES = Object.freeze([
  'branches', 'business_partners', 'company_general_settings', 'company_module_settings',
  'company_notification_settings', 'company_preferences', 'company_security_policies', 'departments',
  'erp_document_lines', 'erp_documents', 'erp_items', 'erp_parties', 'erp_sales',
  'erp_sales_lines', 'erp_stock_balances', 'erp_stock_movements', 'erp_stores'
]);

export const COMPANY_BACKUP_TABLE_GROUPS = Object.freeze([
  ['branches'],
  ['business_partners'],
  ['company_general_settings'],
  ['company_module_settings'],
  ['company_notification_settings'],
  ['company_preferences'],
  ['company_security_policies'],
  ['departments'],
  ['erp_account_balances'],
  ['erp_bank_account', 'erp_bank_accounts'],
  ['erp_chart_of_account', 'erp_chart_of_accounts'],
  ['erp_document_lines'],
  ['erp_document_sequences'],
  ['erp_document', 'erp_documents'],
  ['erp_fiscal_period', 'erp_fiscal_periods'],
  ['erp_goods_receipt_lines'],
  ['erp_goods_receipt', 'erp_goods_receipts'],
  ['erp_item_batches'],
  ['erp_item_consumption_lines'],
  ['erp_item_consumption', 'erp_item_consumptions'],
  ['erp_item_serial_numbers'],
  ['erp_item', 'erp_items'],
  ['erp_journal_entries'],
  ['erp_journal_entry_lines'],
  ['erp_parties'],
  ['erp_payment_allocation', 'erp_payment_allocations'],
  ['erp_payment', 'erp_payments'],
  ['erp_purchase_order_lines'],
  ['erp_purchase_orders'],
  ['erp_sales'],
  ['erp_sales_lines'],
  ['erp_stock_adjustment_lines'],
  ['erp_stock_adjustment', 'erp_stock_adjustments'],
  ['erp_stock_balances'],
  ['erp_stock_count_lines'],
  ['erp_stock_count', 'erp_stock_counts'],
  ['erp_stock_issue_lines'],
  ['erp_stock_issues'],
  ['erp_stock_movement', 'erp_stock_movements'],
  ['erp_stock_return_lines'],
  ['erp_stock_return', 'erp_stock_returns'],
  ['erp_stock_transfer_lines'],
  ['erp_stock_transfers'],
  ['erp_store_request_lines'],
  ['erp_store_request', 'erp_store_requests'],
  ['erp_store', 'erp_stores'],
  ['erp_tax_rates']
].map(group => Object.freeze(group)));

export const COMPANY_BACKUP_TABLES = Object.freeze(
  COMPANY_BACKUP_TABLE_GROUPS.map(group => group[0])
);
const allowedCompanyBackupTables = new Set(COMPANY_BACKUP_TABLE_GROUPS.flat());

const mergeTables = new Set(['branches', 'departments']);
const maximumBackupBytes = 20 * 1024 * 1024;
const backupPageSize = 50;

export function canonicalCompanyBackupJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalCompanyBackupJson).join(',')}]`;
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key =>
      `${JSON.stringify(key)}:${canonicalCompanyBackupJson(value[key])}`
    ).join(',')}}`;
  }
  return JSON.stringify(value);
}

function backupDigest(backup) {
  if (!backup || typeof backup !== 'object' || Array.isArray(backup)) return '';
  const { checksum_sha256: _checksum, ...payload } = backup;
  return crypto.createHash('sha256').update(canonicalCompanyBackupJson(payload)).digest('hex');
}

export function companyBackupChecksumMatches(backup, expectedChecksum) {
  const checksum = expectedChecksum || backup?.checksum_sha256;
  return typeof checksum === 'string'
    && /^[a-f0-9]{64}$/i.test(checksum)
    && checksum.toLowerCase() === backupDigest(backup);
}

function tablesForBackup(backup) {
  if (backup?.version === 1) return LEGACY_COMPANY_BACKUP_TABLES;
  if (backup?.version === 2 && backup.data && typeof backup.data === 'object'
    && !Array.isArray(backup.data)) {
    const tableKeys = Object.keys(backup.data);
    if (tableKeys.length !== COMPANY_BACKUP_TABLE_GROUPS.length
      || tableKeys.some(table => !allowedCompanyBackupTables.has(table))) return null;
    const tables = COMPANY_BACKUP_TABLE_GROUPS.map(group =>
      group.find(table => Object.prototype.hasOwnProperty.call(backup.data, table))
    );
    if (tables.some(table => !table) || new Set(tables).size !== tableKeys.length) return null;
    return tables;
  }
  return null;
}

export function companyBackupShapeError(backup, companyId) {
  if (!backup || typeof backup !== 'object' || Array.isArray(backup)
    || backup.format !== 'NEXORA_COMPANY_BACKUP' || ![1, 2].includes(backup.version)) {
    return 'This is not a supported NEXORA company backup.';
  }
  if (backup.company?.id !== companyId) return 'This backup belongs to a different company.';
  const tables = tablesForBackup(backup);
  if (!tables) {
    return 'This is not a supported NEXORA company backup.';
  }
  if (backup.checksum_sha256 !== undefined
    && !companyBackupChecksumMatches(backup, backup.checksum_sha256)) {
    return 'Backup integrity verification failed.';
  }
  if (!backup.data || typeof backup.data !== 'object' || Array.isArray(backup.data)) {
    return 'The backup data is invalid.';
  }
  const tableKeys = Object.keys(backup.data);
  if (tableKeys.length !== tables.length
    || tables.some(table => !Array.isArray(backup.data[table]))
    || tableKeys.some(table => !tables.includes(table))) {
    return 'The backup is incomplete or contains unsupported tables.';
  }
  for (const table of tables) {
    if (backup.data[table].some(row =>
      !row || typeof row !== 'object' || Array.isArray(row) || row.company_id !== companyId
    )) {
      return `The ${table} records are invalid or belong to another company.`;
    }
  }
  return null;
}

function publicBackupError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  error.publicMessage = message;
  error.code = code;
  return error;
}

async function withCompanyTransaction(pool, companyId, beginStatement, operation) {
  const client = await pool.connect();
  try {
    await client.query(beginStatement);
    await client.query("SELECT set_config('app.current_company_id', $1::text, true)", [companyId]);
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'Company backup transaction and rollback both failed.');
    }
    throw error;
  } finally {
    client.release();
  }
}

async function companyBackupColumns(client, tables) {
  const result = await client.query(`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema='public' AND table_name=ANY($1::text[])
    ORDER BY table_name, ordinal_position
  `, [tables]);
  const columns = new Map();
  for (const row of result.rows) {
    if (!columns.has(row.table_name)) columns.set(row.table_name, []);
    columns.get(row.table_name).push(row.column_name);
  }
  const missing = tables.filter(table =>
    !columns.has(table) || !columns.get(table).includes('company_id') || !columns.get(table).includes('id')
  );
  if (missing.length) {
    throw publicBackupError(
      503,
      'Company backup is unavailable because the operational database schema is incomplete.',
      'BACKUP_SCHEMA_UNAVAILABLE'
    );
  }
  return columns;
}

async function resolveCompanyBackupTables(client) {
  const candidates = [...allowedCompanyBackupTables];
  const result = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema='public' AND table_type='BASE TABLE'
      AND table_name=ANY($1::text[])
  `, [candidates]);
  const available = new Set(result.rows.map(row => row.table_name));
  const tables = COMPANY_BACKUP_TABLE_GROUPS.map(group => group.filter(table => available.has(table)));
  const ambiguous = tables.find(matches => matches.length > 1);
  const missing = tables.find(matches => matches.length === 0);
  if (ambiguous || missing) {
    throw publicBackupError(
      503,
      'Company backup is unavailable because the operational database schema does not match a supported layout.',
      'BACKUP_SCHEMA_UNAVAILABLE'
    );
  }
  return tables.map(matches => matches[0]);
}

async function estimateCompanyBackupSize(client, companyId, tables) {
  let estimate = 512;
  for (const table of tables) {
    const result = await client.query(`
      SELECT COALESCE(SUM(pg_column_size(to_jsonb(t))), 0)::bigint AS row_bytes,
             COUNT(*)::bigint AS row_count
      FROM public."${table}" t
      WHERE t.company_id=$1
    `, [companyId]);
    const rowBytes = Number(result.rows[0].row_bytes);
    const rowCount = Number(result.rows[0].row_count);
    estimate += rowBytes * 2 + rowCount * 256;
    if (!Number.isSafeInteger(rowBytes) || !Number.isSafeInteger(rowCount) || estimate > maximumBackupBytes) {
      throw publicBackupError(
        413,
        'This company backup exceeds the 20 MB limit. Contact your administrator to configure managed backup storage.',
        'BACKUP_SIZE_LIMIT'
      );
    }
  }
}

async function makeCompanyBackup(client, companyAuth) {
  const tables = await resolveCompanyBackupTables(client);
  await companyBackupColumns(client, tables);
  await estimateCompanyBackupSize(client, companyAuth.company_id, tables);

  const backup = {
    format: 'NEXORA_COMPANY_BACKUP',
    version: 2,
    company: {
      id: companyAuth.company_id,
      code: companyAuth.company_code,
      name: companyAuth.company_name
    },
    createdAt: new Date().toISOString(),
    data: Object.fromEntries(tables.map(table => [table, []]))
  };
  let serializedBytes = Buffer.byteLength(canonicalCompanyBackupJson(backup), 'utf8') + 96;

  for (const table of tables) {
    let lastId = null;
    while (true) {
      const result = lastId === null
        ? await client.query(
          `SELECT * FROM public."${table}" WHERE company_id=$1 ORDER BY id LIMIT $2`,
          [companyAuth.company_id, backupPageSize]
        )
        : await client.query(
          `SELECT * FROM public."${table}" WHERE company_id=$1 AND id>$2 ORDER BY id LIMIT $3`,
          [companyAuth.company_id, lastId, backupPageSize]
        );
      if (!result.rows.length) break;

      for (const row of result.rows) {
        const rows = backup.data[table];
        serializedBytes += Buffer.byteLength(canonicalCompanyBackupJson(row), 'utf8') + (rows.length ? 1 : 0);
        if (serializedBytes > maximumBackupBytes) {
          throw publicBackupError(
            413,
            'This company backup exceeds the 20 MB limit. Contact your administrator to configure managed backup storage.',
            'BACKUP_SIZE_LIMIT'
          );
        }
        rows.push(row);
      }
      lastId = result.rows[result.rows.length - 1].id;
    }
  }

  const invalid = companyBackupShapeError(backup, companyAuth.company_id);
  if (invalid) throw publicBackupError(500, 'The company backup could not be validated.', 'BACKUP_VALIDATION_FAILED');
  backup.checksum_sha256 = backupDigest(backup);
  const serialized = canonicalCompanyBackupJson(backup);
  const fileSize = Buffer.byteLength(serialized, 'utf8');
  if (fileSize > maximumBackupBytes) {
    throw publicBackupError(
      413,
      'This company backup exceeds the 20 MB limit. Contact your administrator to configure managed backup storage.',
      'BACKUP_SIZE_LIMIT'
    );
  }
  return { backup, serialized, fileSize, checksum: backup.checksum_sha256 };
}

async function backupTableOrder(client, tables) {
  const result = await client.query(`
    SELECT child.relname AS child_table,
           parent_schema.nspname AS parent_schema,
           parent.relname AS parent_table,
           array_agg(child_column.attname ORDER BY column_pair.ordinality) AS child_columns,
           array_agg(parent_column.attname ORDER BY column_pair.ordinality) AS parent_columns,
           bool_or(parent_column.attname='company_id') AS parent_has_company_id
    FROM pg_constraint constraint_row
    JOIN pg_class child ON child.oid=constraint_row.conrelid
    JOIN pg_namespace child_schema ON child_schema.oid=child.relnamespace
    JOIN pg_class parent ON parent.oid=constraint_row.confrelid
    JOIN pg_namespace parent_schema ON parent_schema.oid=parent.relnamespace
    CROSS JOIN LATERAL unnest(constraint_row.conkey, constraint_row.confkey)
      WITH ORDINALITY AS column_pair(child_attnum, parent_attnum, ordinality)
    JOIN pg_attribute child_column
      ON child_column.attrelid=child.oid AND child_column.attnum=column_pair.child_attnum
    JOIN pg_attribute parent_column
      ON parent_column.attrelid=parent.oid AND parent_column.attnum=column_pair.parent_attnum
    WHERE constraint_row.contype='f'
      AND child_schema.nspname='public'
      AND child.relname=ANY($1::text[])
    GROUP BY child.relname,parent_schema.nspname,parent.relname,constraint_row.oid
  `, [tables]);

  const parents = new Map(tables.map(table => [table, new Set()]));
  for (const row of result.rows) {
    if (row.parent_schema === 'public' && parents.has(row.parent_table)) {
      parents.get(row.child_table)?.add(row.parent_table);
    }
  }
  const ordered = [];
  const remaining = new Set(tables);
  while (remaining.size) {
    const ready = [...remaining].filter(table =>
      [...parents.get(table)].every(parent => !remaining.has(parent))
    );
    if (!ready.length) {
      throw publicBackupError(
        409,
        'This backup has cyclic table dependencies and cannot be restored safely.',
        'BACKUP_DEPENDENCY_CYCLE'
      );
    }
    for (const table of ready) {
      ordered.push(table);
      remaining.delete(table);
    }
  }
  return { ordered, foreignKeys: result.rows };
}

function quoteIdentifier(identifier) {
  return `"${identifier.replace(/"/g, '""')}"`;
}

function foreignKeyValuesMatch(child, parent, foreignKey) {
  return foreignKey.child_columns.every((column, index) =>
    child[column] === parent[foreignKey.parent_columns[index]]
  );
}

async function validateBackupReferences(client, companyId, backup, tables, foreignKeys) {
  const tableSet = new Set(tables);
  for (const foreignKey of foreignKeys) {
    if (foreignKey.parent_schema !== 'public') {
      throw publicBackupError(
        409,
        'This backup references data outside the company database and cannot be restored safely.',
        'BACKUP_EXTERNAL_REFERENCE'
      );
    }
    const childRows = backup.data[foreignKey.child_table] || [];
    for (const child of childRows) {
      const values = foreignKey.child_columns.map(column => child[column]);
      if (values.some(value => value === null || value === undefined)) continue;

      if (foreignKey.parent_schema === 'public' && tableSet.has(foreignKey.parent_table)) {
        const parentRows = backup.data[foreignKey.parent_table] || [];
        const parent = parentRows.find(row => foreignKeyValuesMatch(child, row, foreignKey));
        if (!parent || (foreignKey.parent_has_company_id && parent.company_id !== companyId)) {
          throw publicBackupError(
            409,
            `The ${foreignKey.child_table} backup contains a reference outside this company's backup.`,
            'BACKUP_CROSS_COMPANY_REFERENCE'
          );
        }
        continue;
      }

      const identifiers = foreignKey.parent_columns.map(quoteIdentifier);
      const predicates = identifiers.map((column, index) => `${column}=$${index + 1}`);
      const selectedColumns = foreignKey.parent_has_company_id ? 'company_id' : '1 AS present';
      const result = await client.query(`
        SELECT ${selectedColumns}
        FROM ${quoteIdentifier(foreignKey.parent_schema)}.${quoteIdentifier(foreignKey.parent_table)}
        WHERE ${predicates.join(' AND ')}
        LIMIT 1
      `, values);
      if (!result.rowCount
        || (foreignKey.parent_has_company_id && result.rows[0].company_id !== companyId)) {
        throw publicBackupError(
          409,
          `The ${foreignKey.child_table} backup contains a missing or cross-company reference.`,
          'BACKUP_CROSS_COMPANY_REFERENCE'
        );
      }
    }
  }
}

async function restoreCompanyBackup(client, companyId, membershipId, backup) {
  const tables = tablesForBackup(backup);
  const columnsByTable = await companyBackupColumns(client, tables);
  for (const table of tables) {
    const columns = columnsByTable.get(table);
    for (const row of backup.data[table]) {
      if (Object.keys(row).some(column => !columns.includes(column))
        || !Object.prototype.hasOwnProperty.call(row, 'id')
        || !Object.prototype.hasOwnProperty.call(row, 'company_id')) {
        throw publicBackupError(
          409,
          `The ${table} backup record does not match the current database schema.`,
          'BACKUP_SCHEMA_MISMATCH'
        );
      }
    }
  }
  const company = await client.query('SELECT id FROM public.companies WHERE id=$1 FOR UPDATE', [companyId]);
  if (!company.rowCount) throw new Error('Authenticated company no longer exists.');

  const { ordered: restoreOrder, foreignKeys } = await backupTableOrder(client, tables);
  await validateBackupReferences(client, companyId, backup, tables, foreignKeys);
  for (const table of [...restoreOrder].reverse()) {
    if (!mergeTables.has(table)) {
      await client.query(`DELETE FROM public."${table}" WHERE company_id=$1`, [companyId]);
    }
  }

  let restored = 0;
  for (const table of restoreOrder) {
    const columns = columnsByTable.get(table);
    for (const row of backup.data[table]) {
      const orderedColumns = columns.filter(column => Object.prototype.hasOwnProperty.call(row, column));
      const quotedColumns = orderedColumns.map(column => `"${column}"`);
      const placeholders = orderedColumns.map((_, index) => `$${index + 1}`);
      const values = orderedColumns.map(column => row[column]);
      let conflict = '';
      if (mergeTables.has(table)) {
        const updates = orderedColumns.filter(column => !['id', 'company_id'].includes(column));
        conflict = updates.length
          ? ` ON CONFLICT ("id") DO UPDATE SET ${updates.map(column => `"${column}"=EXCLUDED."${column}"`).join(',')} WHERE public."${table}".company_id=EXCLUDED.company_id`
          : ' ON CONFLICT ("id") DO NOTHING';
      }
      const inserted = await client.query(
        `INSERT INTO public."${table}" (${quotedColumns.join(',')}) VALUES (${placeholders.join(',')})${conflict} RETURNING id`,
        values
      );
      if (!inserted.rowCount) throw new Error(`Could not restore a ${table} record.`);
      restored += 1;
    }
  }

  await client.query(`
    INSERT INTO public.company_audit_logs(
      company_id,membership_id,action_key,module_key,entity_type,description,new_values
    ) VALUES($1,$2,'COMPANY_BACKUP_RESTORED','backup','company','Company backup restored',$3::jsonb)
  `, [companyId, membershipId, JSON.stringify({
    recordCount: restored,
    format: backup.format,
    version: backup.version
  })]);
  return restored;
}

function sendBackupFile(res, backupId, backup, expectedChecksum) {
  const downloadableBackup = backup.checksum_sha256
    ? backup
    : { ...backup, checksum_sha256: expectedChecksum || backupDigest(backup) };
  const filenameId = String(backupId).replace(/[^a-zA-Z0-9_-]/g, '');
  const createdAt = new Date(downloadableBackup.createdAt);
  const date = Number.isNaN(createdAt.getTime()) ? 'backup' : createdAt.toISOString().slice(0, 10);
  const filename = `nexora-company-backup-${date}-${filenameId}.json`;
  res.status(200)
    .type('application/json')
    .attachment(filename)
    .send(canonicalCompanyBackupJson(downloadableBackup));
}

function unavailableSchema(error, res) {
  if (['42P01', '42703'].includes(error?.code)) {
    res.status(503).json({
      error: 'Company backup is unavailable because the backup database migration or operational schema is incomplete.'
    });
    return true;
  }
  return false;
}

export function createCompanyBackupsRouter({ pool, permission }) {
  const router = Router();

  router.get('/backups', permission('backups.read'), async (req, res) => {
    try {
      const items = await withCompanyTransaction(pool, req.companyAuth.company_id, 'BEGIN READ ONLY', async client => {
        const result = await client.query(`
          SELECT id,backup_type,status,storage_provider,file_size_bytes,checksum_sha256,
                 started_at,completed_at,error_message,created_at,
                 (backup_payload IS NOT NULL) downloadable
          FROM public.company_backup_jobs
          WHERE company_id=$1
          ORDER BY created_at DESC
          LIMIT 100
        `, [req.companyAuth.company_id]);
        return result.rows;
      });
      res.json({ items });
    } catch (error) {
      if (unavailableSchema(error, res)) return;
      throw error;
    }
  });

  router.post('/backups', permission('backups.create'), async (req, res) => {
    try {
      const result = await withCompanyTransaction(
        pool,
        req.companyAuth.company_id,
        'BEGIN ISOLATION LEVEL REPEATABLE READ',
        async client => {
          const { backup, fileSize, checksum } = await makeCompanyBackup(client, req.companyAuth);
          const stored = await client.query(`
            INSERT INTO public.company_backup_jobs(
              company_id,requested_by_membership_id,backup_type,status,storage_provider,
              file_size_bytes,checksum_sha256,started_at,completed_at,backup_payload
            ) VALUES($1,$2,'FULL','COMPLETED','DATABASE',$3,$4,NOW(),NOW(),$5::jsonb)
            RETURNING id,backup_type,status,storage_provider,file_size_bytes,checksum_sha256,
                      started_at,completed_at,created_at
          `, [
            req.companyAuth.company_id,
            req.companyAuth.membership_id,
            fileSize,
            checksum,
            JSON.stringify(backup)
          ]);
          await client.query(`
            INSERT INTO public.company_audit_logs(
              company_id,membership_id,action_key,module_key,entity_type,entity_id,description,new_values
            ) VALUES($1,$2,'COMPANY_BACKUP_CREATED','backup','backup',$3,'Company backup created',$4::jsonb)
          `, [
            req.companyAuth.company_id,
            req.companyAuth.membership_id,
            stored.rows[0].id,
            JSON.stringify({ fileSizeBytes: fileSize, checksumSha256: checksum })
          ]);
          return stored.rows[0];
        }
      );
      res.status(201).json({ item: result });
    } catch (error) {
      if (unavailableSchema(error, res)) return;
      throw error;
    }
  });

  router.get('/backups/:backupId/download', permission('backups.read'), async (req, res) => {
    try {
      const result = await withCompanyTransaction(
        pool,
        req.companyAuth.company_id,
        'BEGIN READ ONLY',
        async client => client.query(`
          SELECT id,backup_type,status,file_size_bytes,checksum_sha256,completed_at,backup_payload
          FROM public.company_backup_jobs
          WHERE id=$1 AND company_id=$2 AND status='COMPLETED' AND backup_payload IS NOT NULL
        `, [req.params.backupId, req.companyAuth.company_id])
      );
      if (!result.rowCount) return res.status(404).json({ error: 'Completed backup not found.' });
      const { backup_payload: backup, ...item } = result.rows[0];
      if (!companyBackupChecksumMatches(backup, item.checksum_sha256)) {
        return res.status(409).json({ error: 'Backup integrity verification failed.' });
      }
      const invalid = companyBackupShapeError(backup, req.companyAuth.company_id);
      if (invalid) return res.status(409).json({ error: invalid });
      return sendBackupFile(res, item.id, backup, item.checksum_sha256);
    } catch (error) {
      if (unavailableSchema(error, res)) return;
      throw error;
    }
  });

  router.get('/backups/:backupId', permission('backups.read'), async (req, res) => {
    try {
      const result = await withCompanyTransaction(
        pool,
        req.companyAuth.company_id,
        'BEGIN READ ONLY',
        async client => client.query(`
          SELECT id,backup_type,status,storage_provider,file_size_bytes,checksum_sha256,
                 started_at,completed_at,error_message,created_at
          FROM public.company_backup_jobs WHERE id=$1 AND company_id=$2
        `, [req.params.backupId, req.companyAuth.company_id])
      );
      if (!result.rowCount) return res.status(404).json({ error: 'Backup job not found.' });
      return res.json({ item: result.rows[0] });
    } catch (error) {
      if (unavailableSchema(error, res)) return;
      throw error;
    }
  });

  router.post('/backups/:backupId/cancel', permission('backups.manage'), async (req, res) => {
    try {
      const result = await withCompanyTransaction(
        pool,
        req.companyAuth.company_id,
        'BEGIN',
        async client => client.query(`
          UPDATE public.company_backup_jobs SET status='CANCELLED',completed_at=NOW()
          WHERE id=$1 AND company_id=$2 AND status IN ('QUEUED','RUNNING') RETURNING *
        `, [req.params.backupId, req.companyAuth.company_id])
      );
      if (!result.rowCount) return res.status(404).json({ error: 'Cancelable backup job not found.' });
      return res.json({ item: result.rows[0] });
    } catch (error) {
      if (unavailableSchema(error, res)) return;
      throw error;
    }
  });

  router.post('/backups/restore', permission('backups.restore'), async (req, res) => {
    let backup;
    try {
      const source = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body || {});
      if (Buffer.byteLength(source, 'utf8') > maximumBackupBytes) {
        return res.status(413).json({ error: 'Backup file exceeds the 20 MB limit.' });
      }
      backup = JSON.parse(source);
    } catch {
      return res.status(400).json({ error: 'Backup file is not valid JSON.' });
    }
    const invalid = companyBackupShapeError(backup, req.companyAuth.company_id);
    if (invalid) return res.status(400).json({ error: invalid });
    try {
      const restoredRecords = await withCompanyTransaction(
        pool,
        req.companyAuth.company_id,
        'BEGIN',
        client => restoreCompanyBackup(
          client,
          req.companyAuth.company_id,
          req.companyAuth.membership_id,
          backup
        )
      );
      return res.json({ success: true, restoredRecords });
    } catch (error) {
      if (unavailableSchema(error, res)) return;
      if (['23503', '23505', '23514'].includes(error.code)) {
        return res.status(409).json({
          error: 'This backup conflicts with current company relationships or data constraints. No changes were applied.'
        });
      }
      throw error;
    }
  });

  router.post('/backups/:backupId/restore', permission('backups.restore'), async (req, res) => {
    try {
      const result = await withCompanyTransaction(
        pool,
        req.companyAuth.company_id,
        'BEGIN READ ONLY',
        async client => client.query(`
          SELECT backup_payload,checksum_sha256
          FROM public.company_backup_jobs
          WHERE id=$1 AND company_id=$2 AND status='COMPLETED' AND backup_payload IS NOT NULL
        `, [req.params.backupId, req.companyAuth.company_id])
      );
      if (!result.rowCount) return res.status(404).json({ error: 'Completed backup not found.' });
      const backup = result.rows[0].backup_payload;
      if (!companyBackupChecksumMatches(backup, result.rows[0].checksum_sha256)) {
        return res.status(409).json({ error: 'Backup integrity verification failed.' });
      }
      const invalid = companyBackupShapeError(backup, req.companyAuth.company_id);
      if (invalid) return res.status(409).json({ error: invalid });
      const restoredRecords = await withCompanyTransaction(
        pool,
        req.companyAuth.company_id,
        'BEGIN',
        client => restoreCompanyBackup(
          client,
          req.companyAuth.company_id,
          req.companyAuth.membership_id,
          backup
        )
      );
      return res.json({ success: true, restoredRecords });
    } catch (error) {
      if (unavailableSchema(error, res)) return;
      if (['23503', '23505', '23514'].includes(error.code)) {
        return res.status(409).json({
          error: 'This backup conflicts with current company relationships or data constraints. No changes were applied.'
        });
      }
      throw error;
    }
  });

  return router;
}

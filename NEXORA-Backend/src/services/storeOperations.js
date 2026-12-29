import { logCompanyAudit } from '../middleware/companyAuth.js';

export const storePermissionAliases = {
  read: ['misc-store.read'],
  create: ['misc-store.create'],
  update: ['misc-store.update']
};

const generatedStoreCodePattern = /^(?:STO|STORE)-\d+$/i;

async function nextStoreCode(client, companyId) {
  await client.query(
    `SELECT pg_advisory_xact_lock(hashtext('nexora:erp_stores:code'), hashtext($1))`,
    [companyId]
  );
  const result = await client.query(`
    SELECT COALESCE(MAX(SUBSTRING(code FROM '[0-9]+$')::numeric), 0)::text AS max_code
    FROM public.erp_stores
    WHERE company_id = $1 AND code ~* '^(STO|STORE)-[0-9]+$'
  `, [companyId]);
  const next = BigInt(result.rows[0].max_code || 0) + 1n;
  return `STO-${next.toString().padStart(4, '0')}`;
}

export async function createStoreTransaction(pool, {
  companyId,
  membershipId,
  code,
  name,
  data,
  status,
  req
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const storeCode = !code || generatedStoreCodePattern.test(code)
      ? await nextStoreCode(client, companyId)
      : code;
    const result = await client.query(`
      INSERT INTO public.erp_stores (company_id, code, name, data, status)
      VALUES ($1, $2, $3, $4::jsonb, $5)
      RETURNING id, company_id, code, name, data, status, created_at, updated_at
    `, [companyId, storeCode, name, JSON.stringify(data), status]);
    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'STORE_CREATE',
      moduleKey: 'stores',
      entityType: 'erp_stores',
      entityId: result.rows[0].id,
      newValues: result.rows[0],
      req
    });
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function updateStoreTransaction(pool, {
  companyId,
  membershipId,
  storeId,
  code,
  name,
  data,
  status,
  req
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query(
      `SELECT * FROM public.erp_stores WHERE company_id = $1 AND id = $2 FOR UPDATE`,
      [companyId, storeId]
    );
    if (!existing.rowCount) {
      await client.query('ROLLBACK');
      const error = new Error('Store not found.');
      error.status = 404;
      throw error;
    }
    const cur = existing.rows[0];
    const updated = await client.query(`
      UPDATE public.erp_stores
      SET code = $3, name = $4, data = $5::jsonb, status = $6, updated_at = NOW()
      WHERE company_id = $1 AND id = $2
      RETURNING id, company_id, code, name, data, status, created_at, updated_at
    `, [companyId, storeId, code, name, JSON.stringify(data), status]);
    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'STORE_UPDATE',
      moduleKey: 'stores',
      entityType: 'erp_stores',
      entityId: storeId,
      oldValues: cur,
      newValues: updated.rows[0],
      req
    });
    await client.query('COMMIT');
    return updated.rows[0];
  } catch (error) {
    if (error.status !== 404) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

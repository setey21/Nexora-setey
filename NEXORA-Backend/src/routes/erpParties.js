import { Router } from 'express';
import { z } from 'zod';
import { pool, query } from '../config/db.js';
import { requireCompanyAuth, logCompanyAudit } from '../middleware/companyAuth.js';
import { createStoreTransaction, storePermissionAliases, updateStoreTransaction } from '../services/storeOperations.js';
import { normalizePartyStatus, sanitizePartyData, synchronizePartyDataStatus } from '../services/partyData.js';
import { withCompanyReadOnlyTransaction } from '../database/transaction.js';

const router = Router();
router.use(requireCompanyAuth);

export function createStorePermissionMiddleware(queryFn = query) {
  return aliases => async (req, res, next) => {
    const result = await queryFn(`
      SELECT 1
      FROM public.membership_roles mr
      JOIN public.role_permissions rp ON rp.company_id=mr.company_id AND rp.role_id=mr.role_id
      JOIN public.permissions p ON p.id=rp.permission_id
      WHERE mr.company_id=$1 AND mr.membership_id=$2 AND p.permission_key=ANY($3)
      LIMIT 1
    `, [req.companyAuth.company_id, req.companyAuth.membership_id, aliases]);
    if (!result.rowCount) {
      return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
    }
    next();
  };
}

const requirePermission = createStorePermissionMiddleware();

const partySchema = z.object({
  partyType: z.enum(['CUSTOMER', 'SUPPLIER', 'EMPLOYEE']),
  code: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(1).max(200),
  data: z.record(z.string(), z.unknown()).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional()
});

const storeSchema = z.object({
  code: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(180),
  data: z.record(z.string(), z.unknown()).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional()
});

const uuidSchema = z.string().uuid();
function partyResponseRow(row) {
  if (!row) return row;
  return { ...row, data: sanitizePartyData(row.data) };
}
function partyAuditValues(row) {
  return {
    id: row.id,
    partyType: row.party_type,
    code: row.code,
    name: row.name,
    status: row.status,
    department: row.data?.department || null,
    position: row.data?.position || null
  };
}

const partySortExpressions = {
  code: 'code',
  name: 'name',
  department: "data ->> 'department'",
  position: "data ->> 'position'",
  mobilePhone: "COALESCE(data ->> 'mobilePhone', data ->> 'phone')",
  state: 'status'
};

// =========================================================
// PARTIES (Customers / Suppliers / Employees)
// =========================================================
router.get('/parties', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const partyType = req.query.partyType ? String(req.query.partyType).toUpperCase() : null;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const search = req.query.search ? `%${String(req.query.search).trim()}%` : null;
  const searchField = String(req.query.searchField || 'name');
  const sort = partySortExpressions[String(req.query.sort || 'name')] || partySortExpressions.name;
  const order = String(req.query.order || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
  const requestedPage = Number(req.query.page || 1);
  const requestedPageSize = Number(req.query.pageSize || 25);
  const page = Number.isFinite(requestedPage) ? Math.max(1, Math.floor(requestedPage)) : 1;
  const pageSize = Number.isFinite(requestedPageSize)
    ? Math.min(100, Math.max(1, Math.floor(requestedPageSize)))
    : 25;
  const offset = (page - 1) * pageSize;
  if (partyType && !['CUSTOMER', 'SUPPLIER', 'EMPLOYEE'].includes(partyType)) {
    return res.status(400).json({ error: 'Invalid party type.' });
  }
  if (status && !['ACTIVE', 'INACTIVE'].includes(status)) {
    return res.status(400).json({ error: 'Invalid party status.' });
  }
  const searchKey = Object.hasOwn(partySortExpressions, searchField) ? searchField : 'name';
  const params = [companyId, partyType, status, search, searchKey];
  const where = `
    WHERE ep.company_id = $1
      AND ($2::varchar IS NULL OR ep.party_type = $2::varchar)
      AND ($3::varchar IS NULL OR ep.status = $3::varchar)
      AND ($4::text IS NULL OR CASE $5::text
        WHEN 'code' THEN COALESCE(ep.code, '')
        WHEN 'name' THEN ep.name
        WHEN 'department' THEN COALESCE(ep.data ->> 'department', '')
        WHEN 'position' THEN COALESCE(ep.data ->> 'position', '')
        WHEN 'mobilePhone' THEN COALESCE(ep.data ->> 'mobilePhone', ep.data ->> 'phone', '')
        WHEN 'state' THEN ep.status
        ELSE ep.name
      END ILIKE $4::text)
  `;

  const result = await withCompanyReadOnlyTransaction(companyId, async client => {
    const [countRes, rowsRes] = await Promise.all([
      client.query(`SELECT COUNT(*)::int AS total FROM public.erp_parties AS ep ${where}`, params),
      client.query(`
        SELECT ep.id, ep.company_id, ep.party_type, ep.code, ep.name, ep.data, ep.status, ep.created_at, ep.updated_at,
               CASE WHEN ep.party_type = 'EMPLOYEE' THEN EXISTS (
                 SELECT 1 FROM public.company_memberships AS m
                 WHERE m.company_id = ep.company_id
                   AND (m.employee_id = ep.id OR m.employee_code = ep.code)
               ) ELSE false END AS login_account_linked
        FROM public.erp_parties AS ep
        ${where}
        ORDER BY ${sort} ${order} NULLS LAST, ep.created_at DESC
        LIMIT $6 OFFSET $7
      `, [...params, pageSize, offset])
    ]);
    return { rows: rowsRes.rows, total: countRes.rows[0].total };
  });
  res.json({
    success: true,
    data: result.rows.map(partyResponseRow),
    pagination: { page, pageSize, total: result.total, totalPages: Math.ceil(result.total / pageSize) }
  });
});

router.get('/parties/:id', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid party ID.' });
  const result = await query(`
    SELECT id, company_id, party_type, code, name, data, status, created_at, updated_at
    FROM public.erp_parties
    WHERE company_id = $1 AND id = $2
  `, [req.companyAuth.company_id, req.params.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Party not found.' });
  res.json({ success: true, data: partyResponseRow(result.rows[0]) });
});

router.post('/parties', async (req, res) => {
  const parsed = partySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const { partyType, code, name, data = {}, status = 'ACTIVE' } = parsed.data;
  let normalizedStatus;
  try {
    normalizedStatus = normalizePartyStatus(status);
  } catch (error) {
    return res.status(400).json({ error: error.message, code: 'INVALID_PARTY_STATUS' });
  }
  const normalizedData = synchronizePartyDataStatus(data, normalizedStatus);
  const companyId = req.companyAuth.company_id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(`
      INSERT INTO public.erp_parties (company_id, party_type, code, name, data, status)
      VALUES ($1, $2, $3, $4, $5::jsonb, $6)
      RETURNING id, company_id, party_type, code, name, data, status, created_at, updated_at
    `, [companyId, partyType, code || null, name, JSON.stringify(normalizedData), normalizedStatus]);

    await logCompanyAudit(client, {
      companyId,
      membershipId: req.companyAuth.membership_id,
      actionKey: 'PARTY_CREATE',
      moduleKey: 'parties',
      entityType: 'erp_parties',
      entityId: result.rows[0].id,
      newValues: partyAuditValues(result.rows[0]),
      req
    });

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: result.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ error: 'A party with this code and type already exists.' });
    if (err.code === '23514') {
      console.error('Party update violated database check constraint:', { constraint: err.constraint, detail: err.detail });
      return res.status(400).json({
        error: err.constraint === 'erp_parties_status_check'
          ? 'Invalid employee status. Allowed values are ACTIVE and INACTIVE.'
          : 'Invalid status or field value for this record.',
        code: 'CHECK_CONSTRAINT_VIOLATION'
      });
    }
    throw err;
  } finally {
    client.release();
  }
});

router.patch('/parties/:id', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid party ID.' });
  const parsed = partySchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  const client = await pool.connect();
  let loginAccountLinked = null;
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [companyId]);
    const existing = await client.query(`
      SELECT * FROM public.erp_parties
      WHERE company_id = $1 AND id = $2
      FOR UPDATE
    `, [companyId, req.params.id]);
    if (!existing.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Party not found.' });
    }
    const cur = existing.rows[0];
    if (parsed.data.partyType && parsed.data.partyType !== cur.party_type) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Party type cannot be changed after creation.' });
    }

    let normalizedStatus = cur.status;
    try {
      normalizedStatus = normalizePartyStatus(parsed.data.status ?? cur.status);
    } catch (error) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: error.message, code: 'INVALID_PARTY_STATUS' });
    }
    const mergedData = parsed.data.data !== undefined
      ? { ...(cur.data || {}), ...sanitizePartyData(parsed.data.data) }
      : sanitizePartyData(cur.data || {});
    const normalizedData = synchronizePartyDataStatus(mergedData, normalizedStatus);

    const updated = await client.query(`
      UPDATE public.erp_parties
      SET code = $3,
          name = $4,
          data = $5::jsonb,
          status = $6,
          updated_at = NOW()
      WHERE company_id = $1 AND id = $2
      RETURNING id, company_id, party_type, code, name, data, status, created_at, updated_at
    `, [
      companyId,
      req.params.id,
      parsed.data.code !== undefined ? parsed.data.code : cur.code,
      parsed.data.name ?? cur.name,
      JSON.stringify(normalizedData),
      normalizedStatus
    ]);

    if (cur.party_type === 'EMPLOYEE' && parsed.data.status !== undefined) {
      const membershipStatus = updated.rows[0].status === 'INACTIVE' ? 'SUSPENDED' : updated.rows[0].status;
      const memberships = await client.query(`
        UPDATE public.company_memberships
        SET status = $3::varchar,
            failed_login_attempts = CASE WHEN $3::varchar = 'ACTIVE' THEN 0 ELSE failed_login_attempts END,
            locked_until = CASE WHEN $3::varchar = 'ACTIVE' THEN NULL ELSE locked_until END,
            updated_at = NOW()
        WHERE company_id = $1 AND (employee_id = $2 OR employee_code = $4)
        RETURNING id
      `, [companyId, cur.id, membershipStatus, cur.code]);
      const membershipIds = memberships.rows.map(row => row.id);
      loginAccountLinked = membershipIds.length > 0;
      if (updated.rows[0].status === 'INACTIVE' && membershipIds.length) {
        await client.query(`
          UPDATE public.user_sessions
          SET revoked_at = NOW()
          WHERE company_id = $1 AND membership_id = ANY($2::uuid[]) AND revoked_at IS NULL
        `, [companyId, membershipIds]);
      }
    }

    await logCompanyAudit(client, {
      companyId,
      membershipId: req.companyAuth.membership_id,
      actionKey: 'PARTY_UPDATE',
      moduleKey: 'parties',
      entityType: 'erp_parties',
      entityId: req.params.id,
      oldValues: partyAuditValues(cur),
      newValues: partyAuditValues(updated.rows[0]),
      req
    });
    await client.query('COMMIT');
    res.json({ success: true, data: updated.rows[0], loginAccountLinked });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ error: 'A party with this code and type already exists.' });
    if (err.code === '23514') {
      console.error('Party update violated database check constraint:', { constraint: err.constraint, detail: err.detail });
      return res.status(400).json({
        error: err.constraint === 'erp_parties_status_check'
          ? 'Invalid employee status. Allowed values are ACTIVE and INACTIVE.'
          : 'Invalid status or field value for this record.',
        code: 'CHECK_CONSTRAINT_VIOLATION'
      });
    }
    throw err;
  } finally {
    client.release();
  }
});

router.delete('/parties/:id', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid party ID.' });
  const companyId = req.companyAuth.company_id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query(`
      SELECT * FROM public.erp_parties
      WHERE company_id = $1 AND id = $2
      FOR UPDATE
    `, [companyId, req.params.id]);
    if (!existing.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Party not found.' });
    }
    const result = await client.query(`
      UPDATE public.erp_parties
      SET status = 'INACTIVE',
          data = jsonb_set(
            COALESCE(data, '{}'::jsonb) - 'password' - 'passwordHash' - 'password_hash'
              - 'accountPassword' - 'initialPassword' - 'confirmPassword',
            '{status}', '\"INACTIVE\"'::jsonb, true
          ),
          updated_at = NOW()
      WHERE company_id = $1 AND id = $2
      RETURNING id, company_id, party_type, code, name, data, status, created_at, updated_at
    `, [companyId, req.params.id]);
    await logCompanyAudit(client, {
      companyId,
      membershipId: req.companyAuth.membership_id,
      actionKey: 'PARTY_DEACTIVATE',
      moduleKey: 'parties',
      entityType: 'erp_parties',
      entityId: req.params.id,
      oldValues: partyAuditValues(existing.rows[0]),
      newValues: partyAuditValues(result.rows[0]),
      req
    });
    await client.query('COMMIT');
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// =========================================================
// STORES / WAREHOUSES
// =========================================================
router.get('/stores', requirePermission(storePermissionAliases.read), async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const result = await withCompanyReadOnlyTransaction(companyId, async client => client.query(`
    SELECT id, company_id, code, name, data, status, created_at, updated_at
    FROM public.erp_stores
    WHERE company_id = $1 AND ($2::text IS NULL OR status = $2)
    ORDER BY name ASC
  `, [companyId, status]));
  res.json({ success: true, data: result.rows });
});

router.post('/stores', requirePermission(storePermissionAliases.create), async (req, res) => {
  const parsed = storeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const { code, name, data = {}, status = 'ACTIVE' } = parsed.data;
  const companyId = req.companyAuth.company_id;
  try {
    const result = await createStoreTransaction(pool, {
      companyId,
      membershipId: req.companyAuth.membership_id,
      code,
      name,
      data,
      status,
      req
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'A store with this code already exists.' });
    throw err;
  }
});

router.patch('/stores/:id', requirePermission(storePermissionAliases.update), async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid store ID.' });
  const parsed = storeSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  try {
    const existing = await query(`SELECT * FROM public.erp_stores WHERE company_id = $1 AND id = $2`, [companyId, req.params.id]);
    if (!existing.rowCount) return res.status(404).json({ error: 'Store not found.' });
    const cur = existing.rows[0];
    const updated = await updateStoreTransaction(pool, {
      companyId,
      membershipId: req.companyAuth.membership_id,
      storeId: req.params.id,
      code: parsed.data.code !== undefined ? parsed.data.code : cur.code,
      name: parsed.data.name ?? cur.name,
      data: parsed.data.data !== undefined ? { ...(cur.data || {}), ...parsed.data.data } : (cur.data || {}),
      status: parsed.data.status ?? cur.status,
      req
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: 'Store not found.' });
    if (err.code === '23505') return res.status(409).json({ error: 'A store with this code already exists.' });
    throw err;
  }
});

export default router;

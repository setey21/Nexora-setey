import { Router } from 'express';
import { query } from '../config/db.js';
import { requireCompanyAuth } from '../middleware/companyAuth.js';
import { hasCompanyPermission } from './company.js';
import { withCompanyReadOnlyTransaction } from '../database/transaction.js';

const router = Router();
router.use(requireCompanyAuth);
router.use(async (req, res, next) => {
  if (!await hasCompanyPermission(req, 'modules.read')) {
    return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
  }
  next();
});

router.get('/stock-balances', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const storeId = req.query.storeId || null;
  const itemId = req.query.itemId || null;
  const search = req.query.search ? `%${String(req.query.search).trim()}%` : null;
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 50)));
  const offset = (page - 1) * pageSize;

  const params = [companyId, storeId, itemId, search];
  const where = `
    WHERE sb.company_id = $1
      AND ($2::uuid IS NULL OR sb.store_id = $2::uuid)
      AND ($3::uuid IS NULL OR sb.item_id = $3::uuid)
      AND ($4::text IS NULL OR i.name ILIKE $4 OR COALESCE(i.code, '') ILIKE $4)
  `;
  const result = await withCompanyReadOnlyTransaction(companyId, async client => {
    const [countRes, rowsRes] = await Promise.all([
      client.query(`
        SELECT COUNT(*)::int AS total
        FROM public.erp_stock_balances sb
        JOIN public.erp_items i ON i.company_id = sb.company_id AND i.id = sb.item_id
        ${where}
      `, params),
      client.query(`
        SELECT sb.id, sb.store_id, s.name AS store_name, sb.item_id, i.code AS item_code,
               i.name AS item_name, i.unit_name, sb.quantity, sb.unit_cost,
               (sb.quantity * sb.unit_cost)::numeric(18,4) AS stock_value,
               sb.updated_at
        FROM public.erp_stock_balances sb
        JOIN public.erp_items i ON i.company_id = sb.company_id AND i.id = sb.item_id
        JOIN public.erp_stores s ON s.company_id = sb.company_id AND s.id = sb.store_id
        ${where}
        ORDER BY i.name ASC, s.name ASC
        LIMIT $5 OFFSET $6
      `, [...params, pageSize, offset])
    ]);
    return { rows: rowsRes.rows, total: countRes.rows[0].total };
  });
  res.json({
    success: true,
    data: result.rows,
    pagination: { page, pageSize, total: result.total, totalPages: Math.ceil(result.total / pageSize) }
  });
});

router.get('/stock-movements', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const storeId = req.query.storeId || null;
  const itemId = req.query.itemId || null;
  const documentType = req.query.documentType ? String(req.query.documentType) : null;
  const fromDate = req.query.fromDate || null;
  const toDate = req.query.toDate || null;
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 50)));
  const offset = (page - 1) * pageSize;

  const params = [companyId, storeId, itemId, documentType, fromDate, toDate];
  const where = `
    WHERE sm.company_id = $1
      AND ($2::uuid IS NULL OR sm.store_id = $2::uuid)
      AND ($3::uuid IS NULL OR sm.item_id = $3::uuid)
      AND ($4::text IS NULL OR sm.document_type = $4)
      AND ($5::date IS NULL OR sm.movement_date >= $5::date)
      AND ($6::date IS NULL OR sm.movement_date <= $6::date)
  `;

  const [countRes, rowsRes] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total FROM public.erp_stock_movements sm ${where}`, params),
    query(`
      SELECT sm.*, i.code AS item_code, i.name AS item_name, s.name AS store_name
      FROM public.erp_stock_movements sm
      JOIN public.erp_items i ON i.company_id = sm.company_id AND i.id = sm.item_id
      LEFT JOIN public.erp_stores s ON s.company_id = sm.company_id AND s.id = sm.store_id
      ${where}
      ORDER BY sm.movement_date DESC, sm.created_at DESC
      LIMIT $7 OFFSET $8
    `, [...params, pageSize, offset])
  ]);

  const total = countRes.rows[0].total;
  res.json({
    success: true,
    data: rowsRes.rows,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }
  });
});

router.get('/batches', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const itemId = req.query.itemId || null;
  const storeId = req.query.storeId || null;
  const rows = await query(`
    SELECT b.*, i.code AS item_code, i.name AS item_name, s.name AS store_name
    FROM public.erp_item_batches b
    JOIN public.erp_items i ON i.company_id = b.company_id AND i.id = b.item_id
    JOIN public.erp_stores s ON s.company_id = b.company_id AND s.id = b.store_id
    WHERE b.company_id = $1
      AND ($2::uuid IS NULL OR b.item_id = $2::uuid)
      AND ($3::uuid IS NULL OR b.store_id = $3::uuid)
    ORDER BY b.expiry_date ASC NULLS LAST, b.created_at DESC
  `, [companyId, itemId, storeId]);
  res.json({ success: true, data: rows.rows });
});

router.get('/serial-numbers', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const itemId = req.query.itemId || null;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const rows = await query(`
    SELECT sn.*, i.code AS item_code, i.name AS item_name
    FROM public.erp_item_serial_numbers sn
    JOIN public.erp_items i ON i.company_id = sn.company_id AND i.id = sn.item_id
    WHERE sn.company_id = $1
      AND ($2::uuid IS NULL OR sn.item_id = $2::uuid)
      AND ($3::text IS NULL OR sn.status = $3)
    ORDER BY sn.created_at DESC
  `, [companyId, itemId, status]);
  res.json({ success: true, data: rows.rows });
});

export default router;

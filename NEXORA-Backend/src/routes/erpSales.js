import { Router } from 'express';
import { z } from 'zod';
import { pool, query } from '../config/db.js';
import { requireCompanyAuth, logCompanyAudit } from '../middleware/companyAuth.js';
import { nextDocumentNumber } from '../services/documentSequence.js';
import { applyStockMovement } from '../services/stockLedger.js';
import { calculateDocumentTotals } from './erpProcurement.js';

const router = Router();
router.use(requireCompanyAuth);

const uuidSchema = z.string().uuid();

const saleLineSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.number().positive(),
  unitPrice: z.number().min(0),
  discount: z.number().min(0).optional(),
  tax: z.number().min(0).optional()
});

const createSaleSchema = z.object({
  saleType: z.enum(['CASH', 'CREDIT']),
  customerPartyId: z.string().uuid().nullable().optional(),
  storeId: z.string().uuid().nullable().optional(),
  saleDate: z.string().optional(),
  currency: z.string().trim().min(1).max(10).optional(),
  amountPaid: z.number().min(0).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  lines: z.array(saleLineSchema).min(1)
});

router.get('/sales', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const saleType = req.query.saleType ? String(req.query.saleType).toUpperCase() : null;
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));
  const offset = (page - 1) * pageSize;

  const params = [companyId, status, saleType];
  const where = `
    WHERE company_id = $1
      AND ($2::text IS NULL OR status = $2)
      AND ($3::text IS NULL OR sale_type = $3)
  `;

  const [countRes, rowsRes] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total FROM public.erp_sales ${where}`, params),
    query(`
      SELECT *
      FROM public.erp_sales
      ${where}
      ORDER BY sale_date DESC, created_at DESC
      LIMIT $4 OFFSET $5
    `, [...params, pageSize, offset])
  ]);

  const total = countRes.rows[0].total;
  res.json({
    success: true,
    data: rowsRes.rows,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }
  });
});

router.get('/sales/:id', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid sale ID.' });
  const companyId = req.companyAuth.company_id;
  const [saleRes, linesRes] = await Promise.all([
    query(`SELECT * FROM public.erp_sales WHERE company_id = $1 AND id = $2`, [companyId, req.params.id]),
    query(`
      SELECT l.*, i.code AS item_code, i.name AS item_name
      FROM public.erp_sales_lines l
      LEFT JOIN public.erp_items i ON i.company_id = l.company_id AND i.id = l.item_id
      WHERE l.company_id = $1 AND l.sale_id = $2
    `, [companyId, req.params.id])
  ]);
  if (!saleRes.rowCount) return res.status(404).json({ error: 'Sale not found.' });
  res.json({ success: true, data: { ...saleRes.rows[0], lines: linesRes.rows } });
});

router.post('/sales', async (req, res) => {
  const parsed = createSaleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const totals = calculateDocumentTotals(parsed.data.lines, 'unitPrice');
  const amountPaid = parsed.data.saleType === 'CASH'
    ? totals.total
    : Math.min(totals.total, Number(parsed.data.amountPaid || 0));
  const balance = Number((totals.total - amountPaid).toFixed(4));
  const metaData = { ...(parsed.data.data || {}), storeId: parsed.data.storeId || null };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const voucherNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'sale' });

    const saleRes = await client.query(`
      INSERT INTO public.erp_sales (
        company_id, sale_type, voucher_number, customer_party_id, sale_date,
        status, currency, subtotal, discount, tax, total, amount_paid, balance, data
      )
      VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE), 'PENDING', $6, $7, $8, $9, $10, $11, $12, $13::jsonb)
      RETURNING *
    `, [
      companyId,
      parsed.data.saleType,
      voucherNumber,
      parsed.data.customerPartyId || null,
      parsed.data.saleDate || null,
      parsed.data.currency || 'ETB',
      totals.subtotal,
      totals.discount,
      totals.tax,
      totals.total,
      amountPaid,
      balance,
      JSON.stringify(metaData)
    ]);
    const sale = saleRes.rows[0];

    const insertedLines = [];
    for (const line of totals.lines) {
      const lineRes = await client.query(`
        INSERT INTO public.erp_sales_lines (
          company_id, sale_id, item_id, quantity, unit_price, discount, tax, total
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *
      `, [companyId, sale.id, line.itemId, line.quantity, line.unitPrice, line.discount, line.tax, line.lineTotal]);
      insertedLines.push(lineRes.rows[0]);
    }

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'SALE_CREATE',
      moduleKey: 'sales',
      entityType: 'erp_sales',
      entityId: sale.id,
      newValues: { voucher_number: voucherNumber, total: totals.total },
      req
    });

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { ...sale, lines: insertedLines } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

router.post('/sales/:id/confirm', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid sale ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const storeIdOverride = req.body?.storeId || null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const saleRes = await client.query(`
      SELECT * FROM public.erp_sales WHERE company_id = $1 AND id = $2 FOR UPDATE
    `, [companyId, req.params.id]);

    if (!saleRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Sale not found.' });
    }
    const sale = saleRes.rows[0];
    if (sale.status !== 'PENDING') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Sale cannot be confirmed from status ${sale.status}.` });
    }

    const storeId = storeIdOverride || sale.data?.storeId || null;
    const linesRes = await client.query(`
      SELECT l.*, CASE WHEN i.kind = 'SERVICE' THEN false ELSE i.track_inventory END AS track_inventory
      FROM public.erp_sales_lines l
      LEFT JOIN public.erp_items i ON i.company_id = l.company_id AND i.id = l.item_id
      WHERE l.company_id = $1 AND l.sale_id = $2
    `, [companyId, sale.id]);

    const movements = [];
    for (const line of linesRes.rows) {
      if (line.item_id && line.track_inventory && storeId) {
        const moved = await applyStockMovement(client, {
          companyId,
          storeId,
          itemId: line.item_id,
          quantityDelta: -Number(line.quantity),
          documentType: 'SALE',
          documentId: sale.id,
          movementType: 'OUT',
          movementDate: sale.sale_date
        });
        movements.push(moved.movement);
      }
    }

    const updated = await client.query(`
      UPDATE public.erp_sales
      SET status = 'CONFIRMED', updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `, [sale.id]);

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'SALE_CONFIRM',
      moduleKey: 'sales',
      entityType: 'erp_sales',
      entityId: sale.id,
      newValues: { voucher_number: sale.voucher_number, movements: movements.length },
      req
    });

    await client.query('COMMIT');
    res.json({ success: true, data: { sale: updated.rows[0], movements } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

router.post('/sales/:id/cancel', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid sale ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const saleRes = await client.query(`
      SELECT * FROM public.erp_sales WHERE company_id = $1 AND id = $2 FOR UPDATE
    `, [companyId, req.params.id]);

    if (!saleRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Sale not found.' });
    }
    const sale = saleRes.rows[0];
    if (sale.status === 'CANCELLED') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Sale is already cancelled.' });
    }

    const storeId = req.body?.storeId || sale.data?.storeId || null;
    if (sale.status === 'CONFIRMED' && storeId) {
      const linesRes = await client.query(`
        SELECT l.*, CASE WHEN i.kind = 'SERVICE' THEN false ELSE i.track_inventory END AS track_inventory
        FROM public.erp_sales_lines l
        LEFT JOIN public.erp_items i ON i.company_id = l.company_id AND i.id = l.item_id
        WHERE l.company_id = $1 AND l.sale_id = $2
      `, [companyId, sale.id]);

      for (const line of linesRes.rows) {
        if (line.item_id && line.track_inventory) {
          await applyStockMovement(client, {
            companyId,
            storeId,
            itemId: line.item_id,
            quantityDelta: Number(line.quantity),
            documentType: 'SALE_REVERSAL',
            documentId: sale.id,
            movementType: 'IN'
          });
        }
      }
    }

    const updated = await client.query(`
      UPDATE public.erp_sales
      SET status = 'CANCELLED', updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `, [sale.id]);

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'SALE_CANCEL',
      moduleKey: 'sales',
      entityType: 'erp_sales',
      entityId: sale.id,
      req
    });

    await client.query('COMMIT');
    res.json({ success: true, data: updated.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { pool, query } from '../config/db.js';
import { requireCompanyAuth, logCompanyAudit } from '../middleware/companyAuth.js';
import { nextDocumentNumber } from '../services/documentSequence.js';
import { applyStockMovement } from '../services/stockLedger.js';
import { hasCompanyPermission } from './company.js';

const router = Router();
router.use(requireCompanyAuth);
router.use(async (req, res, next) => {
  const code = req.method === 'GET' ? 'modules.read' : 'modules.update';
  if (!await hasCompanyPermission(req, code)) {
    return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
  }
  next();
});

const uuidSchema = z.string().uuid();

const poLineSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.number().positive(),
  unitCost: z.number().min(0),
  discount: z.number().min(0).optional(),
  tax: z.number().min(0).optional()
});

const createPoSchema = z.object({
  supplierId: z.string().uuid().nullable().optional(),
  branchId: z.string().uuid().nullable().optional(),
  storeId: z.string().uuid().nullable().optional(),
  orderDate: z.string().optional(),
  expectedDate: z.string().nullable().optional(),
  currency: z.string().trim().min(1).max(10).optional(),
  notes: z.string().max(2000).nullable().optional(),
  lines: z.array(poLineSchema).min(1)
});

const grnLineSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.number().positive(),
  unitCost: z.number().min(0),
  batchNumber: z.string().max(100).nullable().optional(),
  serialNumber: z.string().max(150).nullable().optional(),
  expiryDate: z.string().nullable().optional()
});

const createGrnSchema = z.object({
  purchaseOrderId: z.string().uuid().nullable().optional(),
  supplierId: z.string().uuid().nullable().optional(),
  storeId: z.string().uuid(),
  receiptDate: z.string().optional(),
  notes: z.string().max(2000).nullable().optional(),
  lines: z.array(grnLineSchema).min(1)
});

export function calculateDocumentTotals(lines, priceKey = 'unitCost') {
  let subtotal = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  const computedLines = lines.map(line => {
    const qty = Number(line.quantity);
    const price = Number(line[priceKey]);
    const discount = Number(line.discount || 0);
    const tax = Number(line.tax || 0);
    const base = Number((qty * price).toFixed(4));
    const lineTotal = Number((base - discount + tax).toFixed(4));
    subtotal += base;
    totalDiscount += discount;
    totalTax += tax;
    return { ...line, base, discount, tax, lineTotal };
  });
  subtotal = Number(subtotal.toFixed(4));
  totalDiscount = Number(totalDiscount.toFixed(4));
  totalTax = Number(totalTax.toFixed(4));
  const total = Number((subtotal - totalDiscount + totalTax).toFixed(4));
  return { subtotal, discount: totalDiscount, tax: totalTax, total, lines: computedLines };
}

// =========================================================
// PURCHASE ORDERS
// =========================================================
router.get('/purchase-orders', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));
  const offset = (page - 1) * pageSize;

  const params = [companyId, status];
  const where = `WHERE company_id = $1 AND ($2::text IS NULL OR status = $2)`;

  const [countRes, rowsRes] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total FROM public.erp_purchase_orders ${where}`, params),
    query(`
      SELECT *
      FROM public.erp_purchase_orders
      ${where}
      ORDER BY order_date DESC, created_at DESC
      LIMIT $3 OFFSET $4
    `, [...params, pageSize, offset])
  ]);

  const total = countRes.rows[0].total;
  res.json({
    success: true,
    data: rowsRes.rows,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }
  });
});

router.get('/purchase-orders/:id', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid purchase order ID.' });
  const companyId = req.companyAuth.company_id;
  const [headerRes, linesRes] = await Promise.all([
    query(`SELECT * FROM public.erp_purchase_orders WHERE company_id = $1 AND id = $2`, [companyId, req.params.id]),
    query(`
      SELECT l.*, i.code AS item_code, i.name AS item_name
      FROM public.erp_purchase_order_lines l
      JOIN public.erp_items i ON i.company_id = l.company_id AND i.id = l.item_id
      WHERE l.company_id = $1 AND l.purchase_order_id = $2
    `, [companyId, req.params.id])
  ]);
  if (!headerRes.rowCount) return res.status(404).json({ error: 'Purchase order not found.' });
  res.json({ success: true, data: { ...headerRes.rows[0], lines: linesRes.rows } });
});

async function assertSupplierParty(client, companyId, supplierId) {
  if (!supplierId) return;
  const res = await client.query(`
    SELECT id FROM public.erp_parties
    WHERE company_id = $1 AND id = $2 AND party_type = 'SUPPLIER'
  `, [companyId, supplierId]);
  if (!res.rowCount) {
    const err = new Error('Supplier party not found for this company.');
    err.status = 400;
    err.code = 'INVALID_SUPPLIER_PARTY';
    throw err;
  }
}

async function assertPurchaseStoreAndItems(client, companyId, storeId, lines) {
  if (storeId) {
    const store = await client.query(
      `SELECT id FROM public.erp_stores WHERE company_id=$1 AND id=$2 AND status='ACTIVE'`,
      [companyId, storeId]
    );
    if (!store.rowCount) {
      const err = new Error('Store not found for this company or store is inactive.');
      err.status = 400;
      err.code = 'INVALID_STORE';
      throw err;
    }
  }
  const itemIds = [...new Set(lines.map(line => line.itemId).filter(Boolean))];
  const items = await client.query(
    `SELECT id FROM public.erp_items
     WHERE company_id=$1 AND id=ANY($2::uuid[]) AND status='ACTIVE'`,
    [companyId, itemIds]
  );
  if (items.rowCount !== itemIds.length) {
    const err = new Error('One or more trade elements do not belong to this company or are inactive.');
    err.status = 400;
    err.code = 'INVALID_PURCHASE_ITEM';
    throw err;
  }
}

router.post('/purchase-orders', async (req, res) => {
  const parsed = createPoSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const totals = calculateDocumentTotals(parsed.data.lines, 'unitCost');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertSupplierParty(client, companyId, parsed.data.supplierId);
    await assertPurchaseStoreAndItems(client, companyId, parsed.data.storeId, parsed.data.lines);
    const orderNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'purchase_order' });

    const poRes = await client.query(`
      INSERT INTO public.erp_purchase_orders (
        company_id, supplier_id, branch_id, store_id, order_number, order_date,
        expected_date, status, currency, subtotal, discount, tax, total, notes,
        created_by_membership_id
      )
      VALUES ($1, $2, $3, $4, $5, COALESCE($6::date, CURRENT_DATE), $7::date, 'DRAFT', $8, $9, $10, $11, $12, $13, $14)
      RETURNING *
    `, [
      companyId,
      parsed.data.supplierId || null,
      parsed.data.branchId || null,
      parsed.data.storeId || null,
      orderNumber,
      parsed.data.orderDate || null,
      parsed.data.expectedDate || null,
      parsed.data.currency || 'ETB',
      totals.subtotal,
      totals.discount,
      totals.tax,
      totals.total,
      parsed.data.notes || null,
      membershipId
    ]);
    const po = poRes.rows[0];

    const insertedLines = [];
    for (const line of totals.lines) {
      const lineRes = await client.query(`
        INSERT INTO public.erp_purchase_order_lines (
          company_id, purchase_order_id, item_id, quantity, received_quantity,
          unit_cost, discount, tax, line_total
        )
        VALUES ($1, $2, $3, $4, 0, $5, $6, $7, $8)
        RETURNING *
      `, [companyId, po.id, line.itemId, line.quantity, line.unitCost, line.discount, line.tax, line.lineTotal]);
      insertedLines.push(lineRes.rows[0]);
    }

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'PURCHASE_ORDER_CREATE',
      moduleKey: 'procurement',
      entityType: 'erp_purchase_orders',
      entityId: po.id,
      newValues: { order_number: orderNumber, total: totals.total },
      req
    });

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { ...po, lines: insertedLines } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

router.post('/purchase-orders/:id/approve', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid purchase order ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const updated = await query(`
    UPDATE public.erp_purchase_orders
    SET status = 'APPROVED',
        approved_by_membership_id = $3,
        approved_at = NOW(),
        updated_at = NOW()
    WHERE company_id = $1 AND id = $2 AND status = 'DRAFT'
    RETURNING *
  `, [companyId, req.params.id, membershipId]);

  if (!updated.rowCount) return res.status(404).json({ error: 'Draft purchase order not found.' });

  await logCompanyAudit(query, {
    companyId,
    membershipId,
    actionKey: 'PURCHASE_ORDER_APPROVE',
    moduleKey: 'procurement',
    entityType: 'erp_purchase_orders',
    entityId: req.params.id,
    req
  });

  res.json({ success: true, data: updated.rows[0] });
});

// =========================================================
// GOODS RECEIPTS (Updates Inventory Transactionally)
// =========================================================
router.get('/goods-receipts', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const rows = await query(`
    SELECT *
    FROM public.erp_goods_receipts
    WHERE company_id = $1
    ORDER BY receipt_date DESC, created_at DESC
    LIMIT 100
  `, [companyId]);
  res.json({ success: true, data: rows.rows });
});

router.post('/goods-receipts', async (req, res) => {
  const parsed = createGrnSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertSupplierParty(client, companyId, parsed.data.supplierId);
    await assertPurchaseStoreAndItems(client, companyId, parsed.data.storeId, parsed.data.lines);
    const receiptNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'goods_receipt' });

    const grnRes = await client.query(`
      INSERT INTO public.erp_goods_receipts (
        company_id, purchase_order_id, supplier_id, store_id, receipt_number,
        receipt_date, status, notes, received_by_membership_id
      )
      VALUES ($1, $2, $3, $4, $5, COALESCE($6::date, CURRENT_DATE), 'DRAFT', $7, $8)
      RETURNING *
    `, [
      companyId,
      parsed.data.purchaseOrderId || null,
      parsed.data.supplierId || null,
      parsed.data.storeId,
      receiptNumber,
      parsed.data.receiptDate || null,
      parsed.data.notes || null,
      membershipId
    ]);
    const grn = grnRes.rows[0];

    const insertedLines = [];
    for (const line of parsed.data.lines) {
      const lineRes = await client.query(`
        INSERT INTO public.erp_goods_receipt_lines (
          company_id, receipt_id, item_id, quantity, unit_cost,
          batch_number, serial_number, expiry_date
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date)
        RETURNING *
      `, [
        companyId,
        grn.id,
        line.itemId,
        line.quantity,
        line.unitCost,
        line.batchNumber || null,
        line.serialNumber || null,
        line.expiryDate || null
      ]);
      insertedLines.push(lineRes.rows[0]);
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { ...grn, lines: insertedLines } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

router.post('/goods-receipts/:id/confirm', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid goods receipt ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const grnRes = await client.query(`
      SELECT * FROM public.erp_goods_receipts
      WHERE company_id = $1 AND id = $2
      FOR UPDATE
    `, [companyId, req.params.id]);

    if (!grnRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Goods receipt not found.' });
    }
    const grn = grnRes.rows[0];
    if (grn.status !== 'DRAFT') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Goods receipt cannot be confirmed from status ${grn.status}.` });
    }

    const linesRes = await client.query(`
      SELECT * FROM public.erp_goods_receipt_lines
      WHERE company_id = $1 AND receipt_id = $2
    `, [companyId, grn.id]);

    const movements = [];
    for (const line of linesRes.rows) {
      if (grn.purchase_order_id) {
        const poLine = await client.query(`
          SELECT quantity,received_quantity
          FROM public.erp_purchase_order_lines
          WHERE company_id=$1 AND purchase_order_id=$2 AND item_id=$3
          FOR UPDATE
        `, [companyId, grn.purchase_order_id, line.item_id]);
        if (!poLine.rowCount) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            error: 'Received item does not belong to the selected purchase order.',
            code: 'INVALID_GOODS_RECEIPT_ITEM'
          });
        }
        const remaining = Number(poLine.rows[0].quantity) - Number(poLine.rows[0].received_quantity);
        if (Number(line.quantity) > remaining) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            error: `Cannot receive ${line.quantity} for item ${line.item_id}; only ${remaining} remains.`,
            code: 'EXCEEDS_PURCHASE_ORDER_QUANTITY'
          });
        }
      }
      const moved = await applyStockMovement(client, {
        companyId,
        storeId: grn.store_id,
        itemId: line.item_id,
        quantityDelta: Number(line.quantity),
        unitCost: Number(line.unit_cost),
        documentType: 'GOODS_RECEIPT',
        documentId: grn.id,
        movementType: 'IN',
        movementDate: grn.receipt_date
      });
      movements.push(moved.movement);

      if (grn.purchase_order_id) {
        await client.query(`
          UPDATE public.erp_purchase_order_lines
          SET received_quantity = received_quantity + $4
          WHERE company_id = $1 AND purchase_order_id = $2 AND item_id = $3
        `, [companyId, grn.purchase_order_id, line.item_id, line.quantity]);
      }
    }

    const updated = await client.query(`
      UPDATE public.erp_goods_receipts
      SET status = 'CONFIRMED', updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `, [grn.id]);

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'GOODS_RECEIPT_CONFIRM',
      moduleKey: 'goods_receiving',
      entityType: 'erp_goods_receipts',
      entityId: grn.id,
      newValues: { receipt_number: grn.receipt_number, movements: movements.length },
      req
    });

    await client.query('COMMIT');
    res.json({ success: true, data: { receipt: updated.rows[0], movements } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

export default router;

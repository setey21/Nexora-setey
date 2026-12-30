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

// Pure helper exported for unit testing
export function calculateQuantityDifference(previousOrSystemQty, actualOrAdjustedQty) {
  const prev = Number(previousOrSystemQty);
  const actual = Number(actualOrAdjustedQty);
  if (!Number.isFinite(prev) || !Number.isFinite(actual)) {
    throw new Error('Quantities must be valid finite numbers.');
  }
  return Number((actual - prev).toFixed(4));
}

async function assertStoreBelongsToCompany(client, companyId, storeId) {
  const res = await client.query(
    `SELECT id FROM public.erp_stores WHERE company_id = $1 AND id = $2`,
    [companyId, storeId]
  );
  if (!res.rowCount) {
    const err = new Error('Store not found for this company.');
    err.status = 404;
    err.code = 'STORE_NOT_FOUND';
    throw err;
  }
}

// =========================================================
// A. STORE REQUESTS
// =========================================================
const storeRequestSchema = z.object({
  requestingBranchId: z.string().uuid().nullable().optional(),
  requestingDepartmentId: z.string().uuid().nullable().optional(),
  requestDate: z.string().optional(),
  requiredDate: z.string().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  lines: z.array(z.object({
    itemId: z.string().uuid(),
    requestedQuantity: z.number().positive(),
    notes: z.string().max(1000).nullable().optional()
  })).min(1)
});

router.get('/store-requests', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));
  const offset = (page - 1) * pageSize;

  const params = [companyId, status];
  const where = `WHERE company_id = $1 AND ($2::text IS NULL OR status = $2)`;
  const [countRes, rowsRes] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total FROM public.erp_store_requests ${where}`, params),
    query(`
      SELECT * FROM public.erp_store_requests ${where}
      ORDER BY request_date DESC, created_at DESC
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

router.get('/store-requests/:id', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid store request ID.' });
  const companyId = req.companyAuth.company_id;
  const [headerRes, linesRes] = await Promise.all([
    query(`SELECT * FROM public.erp_store_requests WHERE company_id = $1 AND id = $2`, [companyId, req.params.id]),
    query(`
      SELECT l.*, i.code AS item_code, i.name AS item_name
      FROM public.erp_store_request_lines l
      JOIN public.erp_items i ON i.company_id = l.company_id AND i.id = l.item_id
      WHERE l.company_id = $1 AND l.request_id = $2
    `, [companyId, req.params.id])
  ]);
  if (!headerRes.rowCount) return res.status(404).json({ error: 'Store request not found.' });
  res.json({ success: true, data: { ...headerRes.rows[0], lines: linesRes.rows } });
});

router.post('/store-requests', async (req, res) => {
  const parsed = storeRequestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const requestNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'store_request' });

    const headerRes = await client.query(`
      INSERT INTO public.erp_store_requests (
        company_id, request_number, requesting_branch_id, requesting_department_id,
        requested_by_membership_id, request_date, required_date, status, notes
      )
      VALUES ($1, $2, $3, $4, $5, COALESCE($6::date, CURRENT_DATE), $7::date, 'PENDING', $8)
      RETURNING *
    `, [
      companyId,
      requestNumber,
      parsed.data.requestingBranchId || null,
      parsed.data.requestingDepartmentId || null,
      membershipId,
      parsed.data.requestDate || null,
      parsed.data.requiredDate || null,
      parsed.data.notes || null
    ]);
    const header = headerRes.rows[0];

    const lines = [];
    for (const line of parsed.data.lines) {
      const lRes = await client.query(`
        INSERT INTO public.erp_store_request_lines (
          company_id, request_id, item_id, requested_quantity, approved_quantity, issued_quantity, notes
        )
        VALUES ($1, $2, $3, $4, 0, 0, $5)
        RETURNING *
      `, [companyId, header.id, line.itemId, line.requestedQuantity, line.notes || null]);
      lines.push(lRes.rows[0]);
    }

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'STORE_REQUEST_CREATE',
      moduleKey: 'store_requests',
      entityType: 'erp_store_requests',
      entityId: header.id,
      newValues: { request_number: requestNumber },
      req
    });

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { ...header, lines } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

router.post('/store-requests/:id/approve', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid store request ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const reqRes = await client.query(
      `SELECT * FROM public.erp_store_requests WHERE company_id = $1 AND id = $2 FOR UPDATE`,
      [companyId, req.params.id]
    );
    if (!reqRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Store request not found.' });
    }
    if (reqRes.rows[0].status !== 'PENDING') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Store request cannot be approved from status ${reqRes.rows[0].status}.` });
    }

    const overrides = Array.isArray(req.body?.lines) ? req.body.lines : [];
    const linesRes = await client.query(
      `SELECT * FROM public.erp_store_request_lines WHERE company_id = $1 AND request_id = $2`,
      [companyId, req.params.id]
    );
    for (const line of linesRes.rows) {
      const ov = overrides.find(o => o.itemId === line.item_id || o.id === line.id);
      const approvedQty = ov?.approvedQuantity !== undefined
        ? Number(ov.approvedQuantity)
        : Number(line.requested_quantity);
      if (!Number.isFinite(approvedQty) || approvedQty < 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Approved quantity must be a non-negative number.' });
      }
      await client.query(
        `UPDATE public.erp_store_request_lines SET approved_quantity = $2 WHERE id = $1`,
        [line.id, approvedQty]
      );
    }

    const updated = await client.query(`
      UPDATE public.erp_store_requests
      SET status = 'APPROVED', approved_by_membership_id = $2, approved_at = NOW(), updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `, [req.params.id, membershipId]);

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'STORE_REQUEST_APPROVE',
      moduleKey: 'store_requests',
      entityType: 'erp_store_requests',
      entityId: req.params.id,
      req
    });

    await client.query('COMMIT');
    res.json({ success: true, data: updated.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

router.post('/store-requests/:id/reject', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid store request ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const updated = await query(`
    UPDATE public.erp_store_requests
    SET status = 'REJECTED', approved_by_membership_id = $3, approved_at = NOW(), updated_at = NOW()
    WHERE company_id = $1 AND id = $2 AND status = 'PENDING'
    RETURNING *
  `, [companyId, req.params.id, membershipId]);
  if (!updated.rowCount) return res.status(404).json({ error: 'Pending store request not found.' });

  await logCompanyAudit(query, {
    companyId,
    membershipId,
    actionKey: 'STORE_REQUEST_REJECT',
    moduleKey: 'store_requests',
    entityType: 'erp_store_requests',
    entityId: req.params.id,
    req
  });
  res.json({ success: true, data: updated.rows[0] });
});

// =========================================================
// B. STOCK ISSUES
// =========================================================
const stockIssueSchema = z.object({
  requestId: z.string().uuid().nullable().optional(),
  storeId: z.string().uuid(),
  issueDate: z.string().optional(),
  issuedToMembershipId: z.string().uuid().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  lines: z.array(z.object({
    itemId: z.string().uuid(),
    quantity: z.number().positive(),
    unitCost: z.number().min(0).optional()
  })).min(1)
});

router.get('/stock-issues', async (req, res) => {
  const rows = await query(
    `SELECT * FROM public.erp_stock_issues WHERE company_id = $1 ORDER BY issue_date DESC, created_at DESC LIMIT 100`,
    [req.companyAuth.company_id]
  );
  res.json({ success: true, data: rows.rows });
});

router.post('/stock-issues', async (req, res) => {
  const parsed = stockIssueSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertStoreBelongsToCompany(client, companyId, parsed.data.storeId);
    const issueNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'stock_issue' });

    const issueRes = await client.query(`
      INSERT INTO public.erp_stock_issues (
        company_id, request_id, store_id, issue_number, issue_date,
        issued_to_membership_id, issued_by_membership_id, status, notes
      )
      VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE), $6, $7, 'DRAFT', $8)
      RETURNING *
    `, [
      companyId,
      parsed.data.requestId || null,
      parsed.data.storeId,
      issueNumber,
      parsed.data.issueDate || null,
      parsed.data.issuedToMembershipId || null,
      membershipId,
      parsed.data.notes || null
    ]);
    const issue = issueRes.rows[0];

    const lines = [];
    for (const line of parsed.data.lines) {
      const lRes = await client.query(`
        INSERT INTO public.erp_stock_issue_lines (company_id, issue_id, item_id, quantity, unit_cost)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING *
      `, [companyId, issue.id, line.itemId, line.quantity, line.unitCost ?? 0]);
      lines.push(lRes.rows[0]);
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { ...issue, lines } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

router.post('/stock-issues/:id/confirm', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid stock issue ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const issueRes = await client.query(
      `SELECT * FROM public.erp_stock_issues WHERE company_id = $1 AND id = $2 FOR UPDATE`,
      [companyId, req.params.id]
    );
    if (!issueRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Stock issue not found.' });
    }
    const issue = issueRes.rows[0];
    if (issue.status !== 'DRAFT') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Stock issue cannot be confirmed from status ${issue.status}.` });
    }

    const linesRes = await client.query(
      `SELECT * FROM public.erp_stock_issue_lines WHERE company_id = $1 AND issue_id = $2`,
      [companyId, issue.id]
    );

    const movements = [];
    for (const line of linesRes.rows) {
      if (issue.request_id) {
        const reqLine = await client.query(`
          SELECT id, approved_quantity, issued_quantity
          FROM public.erp_store_request_lines
          WHERE company_id = $1 AND request_id = $2 AND item_id = $3
          FOR UPDATE
        `, [companyId, issue.request_id, line.item_id]);
        if (reqLine.rowCount) {
          const remaining = Number(reqLine.rows[0].approved_quantity) - Number(reqLine.rows[0].issued_quantity);
          if (Number(line.quantity) > remaining) {
            await client.query('ROLLBACK');
            return res.status(409).json({
              error: `Cannot issue ${line.quantity} for item ${line.item_id}; only ${remaining} approved remaining.`,
              code: 'EXCEEDS_APPROVED_QUANTITY'
            });
          }
          await client.query(
            `UPDATE public.erp_store_request_lines SET issued_quantity = issued_quantity + $2 WHERE id = $1`,
            [reqLine.rows[0].id, line.quantity]
          );
        }
      }

      const moved = await applyStockMovement(client, {
        companyId,
        storeId: issue.store_id,
        itemId: line.item_id,
        quantityDelta: -Number(line.quantity),
        documentType: 'STOCK_ISSUE',
        documentId: issue.id,
        movementType: 'OUT',
        movementDate: issue.issue_date
      });
      movements.push(moved.movement);
    }

    const updated = await client.query(
      `UPDATE public.erp_stock_issues SET status = 'CONFIRMED', updated_at = NOW() WHERE id = $1 RETURNING *`,
      [issue.id]
    );

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'STOCK_ISSUE_CONFIRM',
      moduleKey: 'stock_issues',
      entityType: 'erp_stock_issues',
      entityId: issue.id,
      newValues: { issue_number: issue.issue_number, movements: movements.length },
      req
    });

    await client.query('COMMIT');
    res.json({ success: true, data: { issue: updated.rows[0], movements } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

router.post('/stock-issues/:id/cancel', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid stock issue ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const issueRes = await client.query(
      `SELECT * FROM public.erp_stock_issues WHERE company_id = $1 AND id = $2 FOR UPDATE`,
      [companyId, req.params.id]
    );
    if (!issueRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Stock issue not found.' });
    }
    const issue = issueRes.rows[0];
    if (issue.status === 'CANCELLED') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Stock issue is already cancelled.' });
    }

    if (issue.status === 'CONFIRMED') {
      const linesRes = await client.query(
        `SELECT * FROM public.erp_stock_issue_lines WHERE company_id = $1 AND issue_id = $2`,
        [companyId, issue.id]
      );
      for (const line of linesRes.rows) {
        await applyStockMovement(client, {
          companyId,
          storeId: issue.store_id,
          itemId: line.item_id,
          quantityDelta: Number(line.quantity),
          documentType: 'STOCK_ISSUE_REVERSAL',
          documentId: issue.id,
          movementType: 'IN'
        });
        if (issue.request_id) {
          await client.query(`
            UPDATE public.erp_store_request_lines
            SET issued_quantity = GREATEST(0, issued_quantity - $4)
            WHERE company_id = $1 AND request_id = $2 AND item_id = $3
          `, [companyId, issue.request_id, line.item_id, line.quantity]);
        }
      }
    }

    const updated = await client.query(
      `UPDATE public.erp_stock_issues SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1 RETURNING *`,
      [issue.id]
    );
    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'STOCK_ISSUE_CANCEL',
      moduleKey: 'stock_issues',
      entityType: 'erp_stock_issues',
      entityId: issue.id,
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

// =========================================================
// C. STOCK TRANSFERS
// =========================================================
const stockTransferSchema = z.object({
  sourceStoreId: z.string().uuid(),
  destinationStoreId: z.string().uuid(),
  transferDate: z.string().optional(),
  notes: z.string().max(2000).nullable().optional(),
  lines: z.array(z.object({
    itemId: z.string().uuid(),
    quantity: z.number().positive(),
    unitCost: z.number().min(0).optional()
  })).min(1)
}).refine(d => d.sourceStoreId !== d.destinationStoreId, {
  message: 'Source and destination stores must be different.'
});

router.get('/stock-transfers', async (req, res) => {
  const rows = await query(
    `SELECT * FROM public.erp_stock_transfers WHERE company_id = $1 ORDER BY transfer_date DESC, created_at DESC LIMIT 100`,
    [req.companyAuth.company_id]
  );
  res.json({ success: true, data: rows.rows });
});

router.post('/stock-transfers', async (req, res) => {
  const parsed = stockTransferSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertStoreBelongsToCompany(client, companyId, parsed.data.sourceStoreId);
    await assertStoreBelongsToCompany(client, companyId, parsed.data.destinationStoreId);
    const transferNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'stock_transfer' });

    const trRes = await client.query(`
      INSERT INTO public.erp_stock_transfers (
        company_id, transfer_number, source_store_id, destination_store_id,
        transfer_date, status, requested_by_membership_id, notes
      )
      VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE), 'DRAFT', $6, $7)
      RETURNING *
    `, [
      companyId,
      transferNumber,
      parsed.data.sourceStoreId,
      parsed.data.destinationStoreId,
      parsed.data.transferDate || null,
      membershipId,
      parsed.data.notes || null
    ]);
    const transfer = trRes.rows[0];

    const lines = [];
    for (const line of parsed.data.lines) {
      const lRes = await client.query(`
        INSERT INTO public.erp_stock_transfer_lines (
          company_id, transfer_id, item_id, quantity, received_quantity, unit_cost
        )
        VALUES ($1, $2, $3, $4, 0, $5)
        RETURNING *
      `, [companyId, transfer.id, line.itemId, line.quantity, line.unitCost ?? 0]);
      lines.push(lRes.rows[0]);
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { ...transfer, lines } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

router.post('/stock-transfers/:id/dispatch', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid stock transfer ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const trRes = await client.query(
      `SELECT * FROM public.erp_stock_transfers WHERE company_id = $1 AND id = $2 FOR UPDATE`,
      [companyId, req.params.id]
    );
    if (!trRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Stock transfer not found.' });
    }
    const transfer = trRes.rows[0];
    if (transfer.status !== 'DRAFT') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Transfer cannot be dispatched from status ${transfer.status}.` });
    }

    const linesRes = await client.query(
      `SELECT * FROM public.erp_stock_transfer_lines WHERE company_id = $1 AND transfer_id = $2`,
      [companyId, transfer.id]
    );
    const movements = [];
    for (const line of linesRes.rows) {
      const moved = await applyStockMovement(client, {
        companyId,
        storeId: transfer.source_store_id,
        itemId: line.item_id,
        quantityDelta: -Number(line.quantity),
        documentType: 'STOCK_TRANSFER_OUT',
        documentId: transfer.id,
        movementType: 'TRANSFER_OUT',
        movementDate: transfer.transfer_date
      });
      movements.push(moved.movement);
    }

    const updated = await client.query(`
      UPDATE public.erp_stock_transfers
      SET status = 'IN_TRANSIT', approved_by_membership_id = $2, updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `, [transfer.id, membershipId]);

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'STOCK_TRANSFER_DISPATCH',
      moduleKey: 'stock_transfers',
      entityType: 'erp_stock_transfers',
      entityId: transfer.id,
      req
    });

    await client.query('COMMIT');
    res.json({ success: true, data: { transfer: updated.rows[0], movements } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

router.post('/stock-transfers/:id/receive', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid stock transfer ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const trRes = await client.query(
      `SELECT * FROM public.erp_stock_transfers WHERE company_id = $1 AND id = $2 FOR UPDATE`,
      [companyId, req.params.id]
    );
    if (!trRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Stock transfer not found.' });
    }
    const transfer = trRes.rows[0];
    if (transfer.status !== 'IN_TRANSIT') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Transfer cannot be received from status ${transfer.status}.` });
    }

    const linesRes = await client.query(
      `SELECT * FROM public.erp_stock_transfer_lines WHERE company_id = $1 AND transfer_id = $2`,
      [companyId, transfer.id]
    );
    const movements = [];
    for (const line of linesRes.rows) {
      const moved = await applyStockMovement(client, {
        companyId,
        storeId: transfer.destination_store_id,
        itemId: line.item_id,
        quantityDelta: Number(line.quantity),
        unitCost: Number(line.unit_cost) > 0 ? Number(line.unit_cost) : null,
        documentType: 'STOCK_TRANSFER_IN',
        documentId: transfer.id,
        movementType: 'TRANSFER_IN'
      });
      movements.push(moved.movement);
      await client.query(
        `UPDATE public.erp_stock_transfer_lines SET received_quantity = $2 WHERE id = $1`,
        [line.id, line.quantity]
      );
    }

    const updated = await client.query(`
      UPDATE public.erp_stock_transfers
      SET status = 'RECEIVED', received_by_membership_id = $2, updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `, [transfer.id, membershipId]);

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'STOCK_TRANSFER_RECEIVE',
      moduleKey: 'stock_transfers',
      entityType: 'erp_stock_transfers',
      entityId: transfer.id,
      req
    });

    await client.query('COMMIT');
    res.json({ success: true, data: { transfer: updated.rows[0], movements } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

// =========================================================
// D. STOCK RETURNS
// =========================================================
const stockReturnSchema = z.object({
  storeId: z.string().uuid(),
  returnDate: z.string().optional(),
  returnType: z.string().trim().min(1).max(30),
  referenceDocumentId: z.string().uuid().nullable().optional(),
  reason: z.string().max(2000).nullable().optional(),
  lines: z.array(z.object({
    itemId: z.string().uuid(),
    quantity: z.number().positive(),
    unitCost: z.number().min(0).optional(),
    conditionStatus: z.string().max(40).optional(),
    notes: z.string().max(1000).nullable().optional()
  })).min(1)
});

router.get('/stock-returns', async (req, res) => {
  const rows = await query(
    `SELECT * FROM public.erp_stock_returns WHERE company_id = $1 ORDER BY return_date DESC, created_at DESC LIMIT 100`,
    [req.companyAuth.company_id]
  );
  res.json({ success: true, data: rows.rows });
});

router.post('/stock-returns', async (req, res) => {
  const parsed = stockReturnSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertStoreBelongsToCompany(client, companyId, parsed.data.storeId);
    const returnNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'stock_return' });

    const retRes = await client.query(`
      INSERT INTO public.erp_stock_returns (
        company_id, return_number, store_id, return_date, return_type,
        reference_document_id, returned_by_membership_id, status, reason
      )
      VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5, $6, $7, 'DRAFT', $8)
      RETURNING *
    `, [
      companyId,
      returnNumber,
      parsed.data.storeId,
      parsed.data.returnDate || null,
      parsed.data.returnType.toUpperCase(),
      parsed.data.referenceDocumentId || null,
      membershipId,
      parsed.data.reason || null
    ]);
    const ret = retRes.rows[0];

    const lines = [];
    for (const line of parsed.data.lines) {
      const lRes = await client.query(`
        INSERT INTO public.erp_stock_return_lines (
          company_id, return_id, item_id, quantity, unit_cost, condition_status, notes
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *
      `, [companyId, ret.id, line.itemId, line.quantity, line.unitCost ?? 0, line.conditionStatus || 'GOOD', line.notes || null]);
      lines.push(lRes.rows[0]);
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { ...ret, lines } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

router.post('/stock-returns/:id/confirm', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid stock return ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const retRes = await client.query(
      `SELECT * FROM public.erp_stock_returns WHERE company_id = $1 AND id = $2 FOR UPDATE`,
      [companyId, req.params.id]
    );
    if (!retRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Stock return not found.' });
    }
    const ret = retRes.rows[0];
    if (ret.status !== 'DRAFT') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Stock return cannot be confirmed from status ${ret.status}.` });
    }

    const linesRes = await client.query(
      `SELECT * FROM public.erp_stock_return_lines WHERE company_id = $1 AND return_id = $2`,
      [companyId, ret.id]
    );
    const movements = [];
    for (const line of linesRes.rows) {
      const condition = String(line.condition_status || 'GOOD').toUpperCase();
      if (condition !== 'DAMAGED' && condition !== 'SCRAP') {
        const moved = await applyStockMovement(client, {
          companyId,
          storeId: ret.store_id,
          itemId: line.item_id,
          quantityDelta: Number(line.quantity),
          unitCost: Number(line.unit_cost) > 0 ? Number(line.unit_cost) : null,
          documentType: 'STOCK_RETURN',
          documentId: ret.id,
          movementType: 'RETURN_IN',
          movementDate: ret.return_date
        });
        movements.push(moved.movement);
      }
    }

    const updated = await client.query(`
      UPDATE public.erp_stock_returns
      SET status = 'CONFIRMED', received_by_membership_id = $2, updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `, [ret.id, membershipId]);

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'STOCK_RETURN_CONFIRM',
      moduleKey: 'stock_returns',
      entityType: 'erp_stock_returns',
      entityId: ret.id,
      newValues: { return_number: ret.return_number, movements: movements.length },
      req
    });

    await client.query('COMMIT');
    res.json({ success: true, data: { stockReturn: updated.rows[0], movements } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

// =========================================================
// E. STOCK ADJUSTMENTS
// =========================================================
const stockAdjustmentSchema = z.object({
  storeId: z.string().uuid(),
  adjustmentDate: z.string().optional(),
  adjustmentType: z.string().trim().min(1).max(30),
  reason: z.string().max(2000).nullable().optional(),
  lines: z.array(z.object({
    itemId: z.string().uuid(),
    adjustedQuantity: z.number().min(0),
    unitCost: z.number().min(0).optional(),
    reason: z.string().max(1000).nullable().optional()
  })).min(1)
});

router.get('/stock-adjustments', async (req, res) => {
  const rows = await query(
    `SELECT * FROM public.erp_stock_adjustments WHERE company_id = $1 ORDER BY adjustment_date DESC, created_at DESC LIMIT 100`,
    [req.companyAuth.company_id]
  );
  res.json({ success: true, data: rows.rows });
});

router.post('/stock-adjustments', async (req, res) => {
  const parsed = stockAdjustmentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertStoreBelongsToCompany(client, companyId, parsed.data.storeId);
    const adjustmentNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'stock_adjustment' });

    const adjRes = await client.query(`
      INSERT INTO public.erp_stock_adjustments (
        company_id, adjustment_number, store_id, adjustment_date, adjustment_type,
        reason, status, created_by_membership_id
      )
      VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5, $6, 'DRAFT', $7)
      RETURNING *
    `, [
      companyId,
      adjustmentNumber,
      parsed.data.storeId,
      parsed.data.adjustmentDate || null,
      parsed.data.adjustmentType.toUpperCase(),
      parsed.data.reason || null,
      membershipId
    ]);
    const adjustment = adjRes.rows[0];

    const lines = [];
    for (const line of parsed.data.lines) {
      const balRes = await client.query(
        `SELECT quantity, unit_cost FROM public.erp_stock_balances WHERE company_id = $1 AND store_id = $2 AND item_id = $3`,
        [companyId, parsed.data.storeId, line.itemId]
      );
      const prevQty = Number(balRes.rows[0]?.quantity || 0);
      const diff = calculateQuantityDifference(prevQty, line.adjustedQuantity);
      const unitCost = line.unitCost ?? Number(balRes.rows[0]?.unit_cost || 0);

      const lRes = await client.query(`
        INSERT INTO public.erp_stock_adjustment_lines (
          company_id, adjustment_id, item_id, previous_quantity, adjusted_quantity,
          difference_quantity, unit_cost, reason
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *
      `, [companyId, adjustment.id, line.itemId, prevQty, line.adjustedQuantity, diff, unitCost, line.reason || null]);
      lines.push(lRes.rows[0]);
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { ...adjustment, lines } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

router.post('/stock-adjustments/:id/approve', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid stock adjustment ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const adjRes = await client.query(
      `SELECT * FROM public.erp_stock_adjustments WHERE company_id = $1 AND id = $2 FOR UPDATE`,
      [companyId, req.params.id]
    );
    if (!adjRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Stock adjustment not found.' });
    }
    const adj = adjRes.rows[0];
    if (adj.status !== 'DRAFT') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Stock adjustment cannot be approved from status ${adj.status}.` });
    }

    const linesRes = await client.query(
      `SELECT * FROM public.erp_stock_adjustment_lines WHERE company_id = $1 AND adjustment_id = $2`,
      [companyId, adj.id]
    );
    const movements = [];
    for (const line of linesRes.rows) {
      const diff = Number(line.difference_quantity);
      if (diff !== 0) {
        const moved = await applyStockMovement(client, {
          companyId,
          storeId: adj.store_id,
          itemId: line.item_id,
          quantityDelta: diff,
          unitCost: Number(line.unit_cost) > 0 ? Number(line.unit_cost) : null,
          documentType: 'STOCK_ADJUSTMENT',
          documentId: adj.id,
          movementType: diff > 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
          movementDate: adj.adjustment_date
        });
        movements.push(moved.movement);
      }
    }

    const updated = await client.query(`
      UPDATE public.erp_stock_adjustments
      SET status = 'APPROVED', approved_by_membership_id = $2, approved_at = NOW(), updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `, [adj.id, membershipId]);

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'STOCK_ADJUSTMENT_APPROVE',
      moduleKey: 'stock_adjustments',
      entityType: 'erp_stock_adjustments',
      entityId: adj.id,
      newValues: { adjustment_number: adj.adjustment_number, movements: movements.length },
      req
    });

    await client.query('COMMIT');
    res.json({ success: true, data: { adjustment: updated.rows[0], movements } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

// =========================================================
// F. STOCK COUNTS
// =========================================================
const stockCountSchema = z.object({
  storeId: z.string().uuid(),
  countDate: z.string().optional(),
  notes: z.string().max(2000).nullable().optional(),
  lines: z.array(z.object({
    itemId: z.string().uuid(),
    countedQuantity: z.number().min(0),
    notes: z.string().max(1000).nullable().optional()
  })).min(1)
});

router.get('/stock-counts', async (req, res) => {
  const rows = await query(
    `SELECT * FROM public.erp_stock_counts WHERE company_id = $1 ORDER BY count_date DESC, created_at DESC LIMIT 100`,
    [req.companyAuth.company_id]
  );
  res.json({ success: true, data: rows.rows });
});

router.post('/stock-counts', async (req, res) => {
  const parsed = stockCountSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertStoreBelongsToCompany(client, companyId, parsed.data.storeId);
    const countNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'stock_count' });

    const cntRes = await client.query(`
      INSERT INTO public.erp_stock_counts (
        company_id, count_number, store_id, count_date, status, counted_by_membership_id, notes
      )
      VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), 'DRAFT', $5, $6)
      RETURNING *
    `, [companyId, countNumber, parsed.data.storeId, parsed.data.countDate || null, membershipId, parsed.data.notes || null]);
    const stockCount = cntRes.rows[0];

    const lines = [];
    for (const line of parsed.data.lines) {
      const balRes = await client.query(
        `SELECT quantity, unit_cost FROM public.erp_stock_balances WHERE company_id = $1 AND store_id = $2 AND item_id = $3`,
        [companyId, parsed.data.storeId, line.itemId]
      );
      const systemQty = Number(balRes.rows[0]?.quantity || 0);
      const diff = calculateQuantityDifference(systemQty, line.countedQuantity);
      const unitCost = Number(balRes.rows[0]?.unit_cost || 0);

      const lRes = await client.query(`
        INSERT INTO public.erp_stock_count_lines (
          company_id, count_id, item_id, system_quantity, counted_quantity,
          difference_quantity, unit_cost, notes
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *
      `, [companyId, stockCount.id, line.itemId, systemQty, line.countedQuantity, diff, unitCost, line.notes || null]);
      lines.push(lRes.rows[0]);
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { ...stockCount, lines } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

router.post('/stock-counts/:id/approve', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid stock count ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cntRes = await client.query(
      `SELECT * FROM public.erp_stock_counts WHERE company_id = $1 AND id = $2 FOR UPDATE`,
      [companyId, req.params.id]
    );
    if (!cntRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Stock count not found.' });
    }
    const cnt = cntRes.rows[0];
    if (cnt.status !== 'DRAFT') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Stock count cannot be approved from status ${cnt.status}.` });
    }

    const linesRes = await client.query(
      `SELECT * FROM public.erp_stock_count_lines WHERE company_id = $1 AND count_id = $2`,
      [companyId, cnt.id]
    );
    const movements = [];
    for (const line of linesRes.rows) {
      const diff = Number(line.difference_quantity || 0);
      if (diff !== 0) {
        const moved = await applyStockMovement(client, {
          companyId,
          storeId: cnt.store_id,
          itemId: line.item_id,
          quantityDelta: diff,
          unitCost: Number(line.unit_cost) > 0 ? Number(line.unit_cost) : null,
          documentType: 'STOCK_COUNT',
          documentId: cnt.id,
          movementType: diff > 0 ? 'COUNT_GAIN' : 'COUNT_LOSS',
          movementDate: cnt.count_date
        });
        movements.push(moved.movement);
      }
    }

    const updated = await client.query(`
      UPDATE public.erp_stock_counts
      SET status = 'APPROVED', approved_by_membership_id = $2, updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `, [cnt.id, membershipId]);

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'STOCK_COUNT_APPROVE',
      moduleKey: 'stock_counts',
      entityType: 'erp_stock_counts',
      entityId: cnt.id,
      newValues: { count_number: cnt.count_number, movements: movements.length },
      req
    });

    await client.query('COMMIT');
    res.json({ success: true, data: { stockCount: updated.rows[0], movements } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

// =========================================================
// G. ITEM CONSUMPTION
// =========================================================
const consumptionSchema = z.object({
  storeId: z.string().uuid(),
  departmentId: z.string().uuid().nullable().optional(),
  consumptionDate: z.string().optional(),
  consumedByMembershipId: z.string().uuid().nullable().optional(),
  purpose: z.string().max(2000).nullable().optional(),
  lines: z.array(z.object({
    itemId: z.string().uuid(),
    quantity: z.number().positive(),
    unitCost: z.number().min(0).optional(),
    notes: z.string().max(1000).nullable().optional()
  })).min(1)
});

router.get('/item-consumptions', async (req, res) => {
  const rows = await query(
    `SELECT * FROM public.erp_item_consumptions WHERE company_id = $1 ORDER BY consumption_date DESC, created_at DESC LIMIT 100`,
    [req.companyAuth.company_id]
  );
  res.json({ success: true, data: rows.rows });
});

router.post('/item-consumptions', async (req, res) => {
  const parsed = consumptionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertStoreBelongsToCompany(client, companyId, parsed.data.storeId);
    const consumptionNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'item_consumption' });

    const conRes = await client.query(`
      INSERT INTO public.erp_item_consumptions (
        company_id, consumption_number, store_id, department_id, consumption_date,
        consumed_by_membership_id, purpose, status
      )
      VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE), $6, $7, 'DRAFT')
      RETURNING *
    `, [
      companyId,
      consumptionNumber,
      parsed.data.storeId,
      parsed.data.departmentId || null,
      parsed.data.consumptionDate || null,
      parsed.data.consumedByMembershipId || membershipId,
      parsed.data.purpose || null
    ]);
    const consumption = conRes.rows[0];

    const lines = [];
    for (const line of parsed.data.lines) {
      const lRes = await client.query(`
        INSERT INTO public.erp_item_consumption_lines (
          company_id, consumption_id, item_id, quantity, unit_cost, notes
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
      `, [companyId, consumption.id, line.itemId, line.quantity, line.unitCost ?? 0, line.notes || null]);
      lines.push(lRes.rows[0]);
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { ...consumption, lines } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

router.post('/item-consumptions/:id/confirm', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid item consumption ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const conRes = await client.query(
      `SELECT * FROM public.erp_item_consumptions WHERE company_id = $1 AND id = $2 FOR UPDATE`,
      [companyId, req.params.id]
    );
    if (!conRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Item consumption not found.' });
    }
    const con = conRes.rows[0];
    if (con.status !== 'DRAFT') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Item consumption cannot be confirmed from status ${con.status}.` });
    }

    const linesRes = await client.query(
      `SELECT * FROM public.erp_item_consumption_lines WHERE company_id = $1 AND consumption_id = $2`,
      [companyId, con.id]
    );
    const movements = [];
    for (const line of linesRes.rows) {
      const moved = await applyStockMovement(client, {
        companyId,
        storeId: con.store_id,
        itemId: line.item_id,
        quantityDelta: -Number(line.quantity),
        documentType: 'ITEM_CONSUMPTION',
        documentId: con.id,
        movementType: 'CONSUMPTION_OUT',
        movementDate: con.consumption_date
      });
      movements.push(moved.movement);
    }

    const updated = await client.query(`
      UPDATE public.erp_item_consumptions
      SET status = 'CONFIRMED', approved_by_membership_id = $2, updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `, [con.id, membershipId]);

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'ITEM_CONSUMPTION_CONFIRM',
      moduleKey: 'item_consumption',
      entityType: 'erp_item_consumptions',
      entityId: con.id,
      newValues: { consumption_number: con.consumption_number, movements: movements.length },
      req
    });

    await client.query('COMMIT');
    res.json({ success: true, data: { consumption: updated.rows[0], movements } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  } finally {
    client.release();
  }
});

export default router;

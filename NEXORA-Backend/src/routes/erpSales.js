import { Router } from 'express';
import { z } from 'zod';
import { pool, query } from '../config/db.js';
import { requireCompanyAuth, logCompanyAudit } from '../middleware/companyAuth.js';
import { nextDocumentNumber } from '../services/documentSequence.js';
import { applyStockMovement } from '../services/stockLedger.js';
import { hasCompanyPermission } from './company.js';
import { withCompanyReadOnlyTransaction } from '../database/transaction.js';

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

const saleLineSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.number().positive(),
  discount: z.number().min(0).optional()
});

export function parseItemTaxRate(item, taxRows = []) {
  const data = item?.data && typeof item.data === 'object' && !Array.isArray(item.data)
    ? item.data
    : {};
  const attributes = data.attributes && typeof data.attributes === 'object' && !Array.isArray(data.attributes)
    ? data.attributes
    : data;
  const configuredTax = String(item?.configuredTax ?? attributes.tax ?? data.tax ?? '').trim();
  if (!configuredTax) {
    const err = new Error(`Tax configuration is missing for item ${item?.id || 'unknown'}.`);
    err.status = 400;
    err.code = 'TAX_CONFIGURATION_REQUIRED';
    throw err;
  }

  const normalized = configuredTax.toLowerCase();
  if (['no tax', 'zero rated', 'exempt'].includes(normalized)) return 0;

  const directRate = configuredTax.match(/(?:^|[^0-9])(\d+(?:\.\d+)?)\s*%?/);
  if (directRate) {
    const rate = Number(directRate[1]);
    if (Number.isFinite(rate) && rate >= 0 && rate <= 100) return rate;
  }

  const taxRow = taxRows.find(row =>
    String(row.status || 'ACTIVE').toUpperCase() === 'ACTIVE'
    && [row.tax_code, row.tax_name].filter(Boolean)
      .some(value => String(value).trim().toLowerCase() === normalized)
  );
  if (taxRow) {
    const rate = Number(taxRow.rate);
    if (Number.isFinite(rate) && rate >= 0 && rate <= 100) return rate;
  }

  const err = new Error(`Tax configuration is invalid for item ${item?.id || 'unknown'}.`);
  err.status = 400;
  err.code = 'INVALID_TAX_CONFIGURATION';
  throw err;
}

export async function resolveAuthoritativeSaleLines(client, companyId, lines) {
  const itemIds = [...new Set(lines.map(line => line.itemId))];
  const itemRes = await client.query(`
    SELECT id, kind, status, selling_price, data
    FROM public.erp_items
    WHERE company_id=$1 AND id=ANY($2::uuid[]) AND status='ACTIVE'
    FOR UPDATE
  `, [companyId, itemIds]);

  if (itemRes.rowCount !== itemIds.length) {
    const err = new Error('One or more trade elements do not belong to this company or are inactive.');
    err.status = 400;
    err.code = 'INVALID_SALE_ITEM';
    throw err;
  }

  const itemById = new Map(itemRes.rows.map(item => [item.id, item]));
  const taxRes = await client.query(`
    SELECT tax_code, tax_name, rate, status
    FROM public.erp_tax_rates
    WHERE company_id=$1
  `, [companyId]);

  return lines.map(line => {
    const quantity = Number(line.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      const err = new Error('Line quantity must be greater than zero.');
      err.status = 400;
      err.code = 'INVALID_SALE_QUANTITY';
      throw err;
    }
    const item = itemById.get(line.itemId);
    const unitPrice = Number(item.selling_price);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      const err = new Error(`Selling price is missing or invalid for item ${line.itemId}.`);
      err.status = 400;
      err.code = 'INVALID_SELLING_PRICE';
      throw err;
    }
    const taxRate = parseItemTaxRate(item, taxRes.rows);
    const discount = Number(line.discount || 0);
    if (!Number.isFinite(discount) || discount < 0) {
      const err = new Error('Discount must be zero or greater.');
      err.status = 400;
      err.code = 'INVALID_DISCOUNT';
      throw err;
    }
    const gross = Number((quantity * unitPrice).toFixed(4));
    if (discount > gross) {
      const err = new Error(`Discount exceeds the line subtotal for item ${line.itemId}.`);
      err.status = 400;
      err.code = 'INVALID_DISCOUNT';
      throw err;
    }
    const taxable = Number(Math.max(0, gross - discount).toFixed(4));
    const tax = Number((taxable * taxRate / 100).toFixed(4));
    const lineTotal = Number((taxable + tax).toFixed(4));
    return {
      itemId: line.itemId,
      quantity,
      unitPrice,
      discount,
      tax: tax,
      taxRate,
      lineTotal
    };
  });
}

export function calculateSaleTotals(lines) {
  let subtotal = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  const computedLines = lines.map(line => {
    const quantity = Number(line.quantity);
    const unitPrice = Number(line.unitPrice);
    const discount = Number(line.discount || 0);
    const taxRate = Number(line.tax || 0);
    const gross = Number((quantity * unitPrice).toFixed(4));
    const taxable = Number(Math.max(0, gross - discount).toFixed(4));
    const tax = Number((taxable * taxRate / 100).toFixed(4));
    const lineTotal = Number((taxable + tax).toFixed(4));
    subtotal += gross;
    totalDiscount += discount;
    totalTax += tax;
    return { ...line, subtotal: gross, discount, tax, lineTotal };
  });
  subtotal = Number(subtotal.toFixed(4));
  totalDiscount = Number(totalDiscount.toFixed(4));
  totalTax = Number(totalTax.toFixed(4));
  const total = Number((subtotal - totalDiscount + totalTax).toFixed(4));
  return { subtotal, discount: totalDiscount, tax: totalTax, total, lines: computedLines };
}

export function calculateAuthoritativeSaleTotals(lines) {
  let subtotal = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  const computedLines = lines.map(line => {
    const quantity = Number(line.quantity);
    const unitPrice = Number(line.unitPrice);
    const discount = Number(line.discount || 0);
    const taxAmount = Number(line.tax || 0);
    const gross = Number((quantity * unitPrice).toFixed(4));
    const lineTotal = Number((gross - discount + taxAmount).toFixed(4));
    subtotal += gross;
    totalDiscount += discount;
    totalTax += taxAmount;
    return { ...line, subtotal: gross, lineTotal };
  });
  subtotal = Number(subtotal.toFixed(4));
  totalDiscount = Number(totalDiscount.toFixed(4));
  totalTax = Number(totalTax.toFixed(4));
  const total = Number((subtotal - totalDiscount + totalTax).toFixed(4));
  return { subtotal, discount: totalDiscount, tax: totalTax, total, lines: computedLines };
}

export function validateCashSaleAccountingConfiguration(accounts, sale, hasTrackedLines) {
  const byCode = new Map(accounts.map(account => [account.account_code, account]));
  const required = [
    ['1000', 'Cash on Hand'],
    ['4000', 'Sales Revenue']
  ];
  if (Number(sale.tax) > 0) required.push(['2100', 'Tax Payable']);
  if (hasTrackedLines) {
    required.push(['1200', 'Inventory']);
    required.push(['5000', 'Cost of Goods Sold']);
  }

  const missing = required.filter(([code]) =>
    !byCode.has(code)
    || String(byCode.get(code).status || 'ACTIVE').toUpperCase() !== 'ACTIVE'
  );
  if (missing.length) {
    const err = new Error(`Cash Sale accounting configuration is missing active accounts: ${missing.map(([, name]) => name).join(', ')}.`);
    err.status = 409;
    err.code = 'ACCOUNTING_CONFIG_REQUIRED';
    throw err;
  }
  return byCode;
}

async function createCashSaleJournal(client, {
  companyId,
  membershipId,
  sale,
  movements,
  trackedLineCost,
  hasTrackedLines
}) {
  const existing = await client.query(`
    SELECT id
    FROM public.erp_journal_entries
    WHERE company_id=$1 AND source_module='SALE' AND source_document_id=$2
    LIMIT 1
  `, [companyId, sale.id]);
  if (existing.rowCount) return existing.rows[0];

  const accountCodes = ['1000', '4000', '2100', '1200', '5000'];
  const accountRes = await client.query(`
    SELECT id, account_code, status
    FROM public.erp_chart_of_accounts
    WHERE company_id=$1 AND account_code=ANY($2::varchar[])
  `, [companyId, accountCodes]);
  const byCode = validateCashSaleAccountingConfiguration(
    accountRes.rows,
    sale,
    hasTrackedLines
  );

  const journalLines = [
    { accountId: byCode.get('1000').id, description: 'Cash received', debit: sale.total, credit: 0 },
    { accountId: byCode.get('4000').id, description: 'Sales revenue', debit: 0, credit: Number(sale.subtotal) - Number(sale.discount) }
  ];
  if (Number(sale.tax) > 0) {
    journalLines.push({
      accountId: byCode.get('2100').id,
      description: 'Sales tax payable',
      debit: 0,
      credit: Number(sale.tax)
    });
  }
  if (hasTrackedLines) {
    journalLines.push(
      { accountId: byCode.get('5000').id, description: 'Cost of goods sold', debit: trackedLineCost, credit: 0 },
      { accountId: byCode.get('1200').id, description: 'Inventory', debit: 0, credit: trackedLineCost }
    );
  }

  const journalDebit = Number(journalLines.reduce((sum, line) => sum + line.debit, 0).toFixed(4));
  const journalCredit = Number(journalLines.reduce((sum, line) => sum + line.credit, 0).toFixed(4));
  if (journalDebit !== journalCredit) {
    const err = new Error('Cash Sale accounting journal does not balance.');
    err.status = 409;
    err.code = 'UNBALANCED_SALE_JOURNAL';
    throw err;
  }

  const journalNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'journal_entry' });
  const journalRes = await client.query(`
    INSERT INTO public.erp_journal_entries (
      company_id, fiscal_period_id, journal_number, journal_date, reference_number,
      description, source_module, source_document_id, status,
      total_debit, total_credit, created_by_membership_id, posted_by_membership_id, posted_at
    )
    VALUES (
      $1, NULL, $2, COALESCE($3::date,CURRENT_DATE), $4,
      $5, 'SALE', $6, 'POSTED',
      $7, $8, $9, $9, NOW()
    )
    RETURNING *
  `, [
    companyId,
    journalNumber,
    sale.sale_date,
    sale.voucher_number,
    `Cash Sale ${sale.voucher_number}`,
    sale.id,
    journalDebit,
    journalCredit,
    membershipId
  ]);
  const journal = journalRes.rows[0];

  for (const line of journalLines) {
    await client.query(`
      INSERT INTO public.erp_journal_entry_lines (
        company_id, journal_entry_id, account_id, description, debit, credit
      )
      VALUES ($1,$2,$3,$4,$5,$6)
    `, [companyId, journal.id, line.accountId, line.description, line.debit, line.credit]);
  }
  return journal;
}

const createSaleSchema = z.object({
  saleType: z.enum(['CASH', 'CREDIT']),
  customerPartyId: z.string().uuid().nullable().optional(),
  storeId: z.string().uuid().nullable().optional(),
  saleDate: z.string().optional(),
  currency: z.string().trim().min(1).max(10).optional(),
  amountPaid: z.number().min(0).optional(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
  data: z.object({
    paymentMethod: z.enum([
      'Cash', 'Bank Transfer', 'Bank Deposit', 'Cheque',
      'Mobile Money', 'Telebirr', 'CBE Birr', 'POS', 'Other'
    ]).optional(),
    dueDate: z.string().nullable().optional()
  }).passthrough().optional(),
  lines: z.array(saleLineSchema).min(1)
}).superRefine((value, context) => {
  const itemIds = value.lines.map(line => line.itemId);
  if (new Set(itemIds).size !== itemIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['lines'],
      message: 'Duplicate trade elements must be merged into one sales line.'
    });
  }
});

router.get('/sales', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const saleType = req.query.saleType ? String(req.query.saleType).toUpperCase() : null;
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));
  const offset = (page - 1) * pageSize;
  const result = await withCompanyReadOnlyTransaction(companyId, async client => {
    const params = [companyId, status, saleType];
    const where = `
      WHERE company_id = $1
        AND ($2::text IS NULL OR status = $2)
        AND ($3::text IS NULL OR sale_type = $3)
    `;
    const [countRes, rowsRes] = await Promise.all([
      client.query(`SELECT COUNT(*)::int AS total FROM public.erp_sales ${where}`, params),
      client.query(`
        SELECT *
        FROM public.erp_sales
        ${where}
        ORDER BY sale_date DESC, created_at DESC
        LIMIT $4 OFFSET $5
      `, [...params, pageSize, offset])
    ]);
    return {
      rows: rowsRes.rows,
      total: countRes.rows[0].total
    };
  });
  res.json({
    success: true,
    data: result.rows,
    pagination: {
      page,
      pageSize,
      total: result.total,
      totalPages: Math.ceil(result.total / pageSize)
    }
  });
});

router.get('/sales/:id', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid sale ID.' });
  const companyId = req.companyAuth.company_id;
  const result = await withCompanyReadOnlyTransaction(companyId, async client => {
    const [saleRes, linesRes] = await Promise.all([
      client.query(`SELECT * FROM public.erp_sales WHERE company_id = $1 AND id = $2`, [companyId, req.params.id]),
      client.query(`
        SELECT l.*, i.code AS item_code, i.name AS item_name
        FROM public.erp_sales_lines l
        LEFT JOIN public.erp_items i ON i.company_id = l.company_id AND i.id = l.item_id
        WHERE l.company_id = $1 AND l.sale_id = $2
      `, [companyId, req.params.id])
    ]);
    return { saleRes, linesRes };
  });
  if (!result.saleRes.rowCount) return res.status(404).json({ error: 'Sale not found.' });
  res.json({ success: true, data: { ...result.saleRes.rows[0], lines: result.linesRes.rows } });
});

async function assertCustomerParty(client, companyId, customerPartyId) {
  if (!customerPartyId) return;
  const res = await client.query(`
    SELECT id FROM public.erp_parties
    WHERE company_id = $1 AND id = $2 AND party_type = 'CUSTOMER'
  `, [companyId, customerPartyId]);
  if (!res.rowCount) {
    const err = new Error('Customer party not found for this company.');
    err.status = 400;
    err.code = 'INVALID_CUSTOMER_PARTY';
    throw err;
  }
}

async function assertStoreAndItems(client, companyId, storeId, lines) {
  if (!storeId) {
    const err = new Error('A store is required for this sale.');
    err.status = 400;
    err.code = 'STORE_REQUIRED';
    throw err;
  }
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
  const itemIds = [...new Set(lines.map(line => line.itemId).filter(Boolean))];
  const items = await client.query(
    `SELECT id FROM public.erp_items
     WHERE company_id=$1 AND id=ANY($2::uuid[]) AND status='ACTIVE'`,
    [companyId, itemIds]
  );
  if (items.rowCount !== itemIds.length) {
    const err = new Error('One or more trade elements do not belong to this company or are inactive.');
    err.status = 400;
    err.code = 'INVALID_SALE_ITEM';
    throw err;
  }
}

router.post('/sales', async (req, res) => {
  const parsed = createSaleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const headerIdempotencyKey = String(req.get('Idempotency-Key') || '').trim();
  if (headerIdempotencyKey && (headerIdempotencyKey.length < 8 || headerIdempotencyKey.length > 128)) {
    return res.status(400).json({
      error: 'Idempotency-Key must contain 8 to 128 characters.',
      code: 'INVALID_IDEMPOTENCY_KEY'
    });
  }
  const idempotencyKey = parsed.data.idempotencyKey || headerIdempotencyKey || null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [companyId]);
    await assertCustomerParty(client, companyId, parsed.data.customerPartyId);
    await assertStoreAndItems(client, companyId, parsed.data.storeId, parsed.data.lines);
    if (idempotencyKey) {
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
        [`${companyId}:${idempotencyKey}`]
      );
      const duplicate = await client.query(`
        SELECT id FROM public.erp_sales
        WHERE company_id=$1 AND data->>'idempotencyKey'=$2
        LIMIT 1
      `, [companyId, idempotencyKey]);
      if (duplicate.rowCount) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          error: 'A sale with this idempotency key already exists.',
          code: 'DUPLICATE_SALE_REQUEST'
        });
      }
    }

    const authoritativeLines = await resolveAuthoritativeSaleLines(client, companyId, parsed.data.lines);
    const totals = calculateAuthoritativeSaleTotals(authoritativeLines);
    if (parsed.data.saleType === 'CASH' && totals.total <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: 'A Cash Sale must have a positive grand total.',
        code: 'ZERO_VALUE_CASH_SALE'
      });
    }
    let amountPaid;
    if (parsed.data.saleType === 'CASH') {
      if (parsed.data.amountPaid === undefined) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: 'Amount Paid is required for a cash sale.',
          code: 'AMOUNT_PAID_REQUIRED'
        });
      }
      amountPaid = Number(parsed.data.amountPaid);
      if (!Number.isFinite(amountPaid) || amountPaid < 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: 'Amount Paid must be zero or greater.',
          code: 'INVALID_AMOUNT_PAID'
        });
      }
      if (amountPaid + 0.0001 < totals.total) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: `Amount Paid must cover the sale total of ${totals.total.toFixed(4)}.`,
          code: 'INSUFFICIENT_PAYMENT'
        });
      }
    } else {
      amountPaid = Math.min(totals.total, Number(parsed.data.amountPaid || 0));
    }
    const balance = Number(Math.max(0, totals.total - amountPaid).toFixed(4));
    const exchangeAmount = parsed.data.saleType === 'CASH'
      ? Number(Math.max(0, amountPaid - totals.total).toFixed(4))
      : 0;
    const metaData = {
      ...(parsed.data.data || {}),
      storeId: parsed.data.storeId || null,
      idempotencyKey,
      exchangeAmount,
      pricingSource: 'ERP_ITEM_MASTER'
    };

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
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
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
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [companyId]);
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
    if (sale.sale_type === 'CASH'
      && Number(Number(sale.amount_paid).toFixed(4)) !== Number(Number(sale.total).toFixed(4))) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: 'Cash overpayment cannot be posted until an exchange-liability account is configured.',
        code: 'CASH_EXCHANGE_ACCOUNTING_NOT_CONFIGURED'
      });
    }

    const storeId = storeIdOverride || sale.data?.storeId || null;
    await assertStoreAndItems(client, companyId, storeId, (
      await client.query(
        `SELECT item_id AS "itemId",quantity FROM public.erp_sales_lines
         WHERE company_id=$1 AND sale_id=$2`,
        [companyId, sale.id]
      )
    ).rows);
    const linesRes = await client.query(`
      SELECT l.*, i.purchase_price,
             CASE WHEN i.kind = 'SERVICE' THEN false ELSE i.track_inventory END AS track_inventory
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

    let trackedLineCost = 0;
    for (const movement of movements) {
      const line = linesRes.rows.find(row => row.item_id === movement.item_id);
      const quantity = Math.abs(Number(movement.quantity_delta));
      const unitCost = Number(movement.unit_cost ?? line?.purchase_price ?? 0);
      trackedLineCost += Number.isFinite(unitCost) && unitCost >= 0
        ? quantity * unitCost
        : 0;
    }
    trackedLineCost = Number(trackedLineCost.toFixed(4));

    let saleJournal = null;
    if (sale.sale_type === 'CASH') {
      saleJournal = await createCashSaleJournal(client, {
        companyId,
        membershipId,
        sale,
        movements,
          trackedLineCost,
          hasTrackedLines: movements.length > 0
      });
    }

    if (sale.sale_type === 'CASH' && Number(sale.amount_paid) > 0) {
      const existingAllocation = await client.query(`
        SELECT pa.id
        FROM public.erp_payment_allocations pa
        JOIN public.erp_payments p ON p.company_id=pa.company_id AND p.id=pa.payment_id
        WHERE pa.company_id=$1 AND pa.document_type='SALE' AND pa.document_id=$2
        LIMIT 1
      `, [companyId, sale.id]);
      if (!existingAllocation.rowCount) {
        const paymentNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'payment' });
        const paymentMethod = String(sale.data?.paymentMethod || 'Cash').slice(0, 40);
        const paymentRes = await client.query(`
          INSERT INTO public.erp_payments (
            company_id, payment_number, payment_type, party_id, payment_date,
            currency, amount, payment_method, reference_number, status,
            notes, created_by_membership_id
          )
          VALUES ($1,$2,'RECEIPT',$3,COALESCE($4::date,CURRENT_DATE),$5,$6,$7,NULL,'POSTED',
                  $8,$9)
          RETURNING *
        `, [
          companyId,
          paymentNumber,
          sale.customer_party_id || null,
          sale.sale_date,
          sale.currency || 'ETB',
          sale.amount_paid,
          paymentMethod,
          `Cash sale ${sale.voucher_number}`,
          membershipId
        ]);
        await client.query(`
          INSERT INTO public.erp_payment_allocations (
            company_id, payment_id, document_type, document_id, allocated_amount
          )
          VALUES ($1,$2,'SALE',$3,$4)
        `, [companyId, paymentRes.rows[0].id, sale.id, sale.total]);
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
      newValues: {
        voucher_number: sale.voucher_number,
        movements: movements.length,
        journal_id: saleJournal?.id || null
      },
      req
    });

    await client.query('COMMIT');
    res.json({ success: true, data: { sale: updated.rows[0], movements, journal: saleJournal } });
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
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [companyId]);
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
    if (sale.status === 'RETURNED') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Returned sales must be reversed through sale return history, not cancelled.', code: 'SALE_RETURNED' });
    }
    if (sale.status === 'CONFIRMED' && sale.sale_type === 'CASH') {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: 'Confirmed Cash Sales require a dedicated reversal workflow and cannot be cancelled directly.',
        code: 'CONFIRMED_CASH_SALE_REVERSAL_REQUIRED'
      });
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

const salesReturnSchema = z.object({
  storeId: z.string().uuid().nullable().optional(),
  reason: z.string().trim().max(2000).nullable().optional(),
  lines: z.array(z.object({
    itemId: z.string().uuid(),
    quantity: z.number().positive()
  })).min(1)
});

router.post('/sales/:id/return', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) {
    return res.status(400).json({ error: 'Invalid sale ID.' });
  }
  const parsed = salesReturnSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues });
  }

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [companyId]);
    const saleRes = await client.query(
      `SELECT * FROM public.erp_sales WHERE company_id=$1 AND id=$2 FOR UPDATE`,
      [companyId, req.params.id]
    );
    if (!saleRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Sale not found.' });
    }
    const sale = saleRes.rows[0];
    if (!['CONFIRMED', 'RETURNED'].includes(sale.status)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Sale cannot be returned from status ${sale.status}.` });
    }

    const storeId = parsed.data.storeId || sale.data?.storeId || null;
    if (!storeId) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'A store is required to return sale items.', code: 'STORE_REQUIRED' });
    }

    const originalLines = await client.query(
      `SELECT item_id,quantity FROM public.erp_sales_lines WHERE company_id=$1 AND sale_id=$2`,
      [companyId, sale.id]
    );
    const originalByItem = new Map(originalLines.rows.map(row => [row.item_id, Number(row.quantity)]));
    const previousReturns = Array.isArray(sale.data?.returns) ? sale.data.returns : [];
    const returnedByItem = new Map();
    for (const previous of previousReturns) {
      for (const line of previous.lines || []) {
        returnedByItem.set(line.itemId, (returnedByItem.get(line.itemId) || 0) + Number(line.quantity));
      }
    }

    const normalizedLines = [];
    for (const line of parsed.data.lines) {
      const originalQty = originalByItem.get(line.itemId) || 0;
      if (!originalQty) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Returned item was not sold on this sale.', code: 'INVALID_SALE_RETURN_ITEM' });
      }
      const alreadyReturned = returnedByItem.get(line.itemId) || 0;
      const duplicateInRequest = normalizedLines.find(row => row.itemId === line.itemId);
      if (duplicateInRequest) {
        duplicateInRequest.quantity += line.quantity;
      } else {
        normalizedLines.push({ ...line });
      }
      const returnedNow = normalizedLines.find(row => row.itemId === line.itemId)?.quantity || 0;
      if (alreadyReturned + returnedNow > originalQty) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Returned quantity exceeds the eligible original sold quantity.', code: 'RETURN_QUANTITY_EXCEEDED' });
      }
    }

    const movements = [];
    for (const line of normalizedLines) {
      const moved = await applyStockMovement(client, {
        companyId,
        storeId,
        itemId: line.itemId,
        quantityDelta: line.quantity,
        documentType: 'SALE_RETURN',
        documentId: sale.id,
        movementType: 'RETURN_IN',
        movementDate: sale.sale_date,
        data: { reason: parsed.data.reason || null }
      });
      movements.push(moved.movement);
    }

    const existingReturns = previousReturns;
    const nextReturns = [...existingReturns, {
      returnedAt: new Date().toISOString(),
      reason: parsed.data.reason || null,
      lines: normalizedLines
    }];
    const updated = await client.query(
      `UPDATE public.erp_sales
       SET status='RETURNED', data=COALESCE(data,'{}'::jsonb)||jsonb_build_object('returns',$3::jsonb), updated_at=NOW()
       WHERE id=$1
       RETURNING *`,
      [sale.id, null, JSON.stringify(nextReturns)]
    );

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'SALE_RETURN',
      moduleKey: 'sales',
      entityType: 'erp_sales',
      entityId: sale.id,
      newValues: { reason: parsed.data.reason || null, lines: normalizedLines, movements: movements.length },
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

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { pool, query } from '../config/db.js';
import { requireCompanyAuth, logCompanyAudit } from '../middleware/companyAuth.js';
import { nextDocumentNumber } from '../services/documentSequence.js';
import { withCompanyReadOnlyTransaction } from '../database/transaction.js';

const router = Router();
router.use(requireCompanyAuth);

const uuidSchema = z.string().uuid();

export function validateBalancedJournalLines(lines) {
  let totalDebit = 0;
  let totalCredit = 0;
  for (const line of lines) {
    const debit = Number(line.debit || 0);
    const credit = Number(line.credit || 0);
    if (debit < 0 || credit < 0) return { valid: false, error: 'Debit and credit amounts must be non-negative.' };
    if (debit > 0 && credit > 0) return { valid: false, error: 'A journal line cannot have both debit and credit.' };
    totalDebit += debit;
    totalCredit += credit;
  }
  totalDebit = Number(totalDebit.toFixed(4));
  totalCredit = Number(totalCredit.toFixed(4));
  if (totalDebit <= 0 || totalDebit !== totalCredit) {
    return { valid: false, error: `Journal entry must balance. Debit (${totalDebit}) != Credit (${totalCredit}).` };
  }
  return { valid: true, totalDebit, totalCredit };
}

// =========================================================
// CHART OF ACCOUNTS
// =========================================================
const accountSchema = z.object({
  accountCode: z.string().trim().min(1).max(50),
  accountName: z.string().trim().min(1).max(180),
  accountType: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']),
  parentAccountId: z.string().uuid().nullable().optional(),
  normalBalance: z.enum(['DEBIT', 'CREDIT']),
  isControlAccount: z.boolean().optional(),
  description: z.string().max(1000).nullable().optional()
});

router.get('/chart-of-accounts', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const result = await withCompanyReadOnlyTransaction(companyId, client => client.query(`
    SELECT * FROM public.erp_chart_of_accounts
    WHERE company_id = $1
    ORDER BY account_code ASC
  `, [companyId]));
  res.json({ success: true, data: result.rows });
});

router.post('/chart-of-accounts', async (req, res) => {
  const parsed = accountSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const companyId = req.companyAuth.company_id;
  try {
    const r = await query(`
      INSERT INTO public.erp_chart_of_accounts (
        company_id, account_code, account_name, account_type, parent_account_id,
        normal_balance, is_control_account, description
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `, [
      companyId,
      parsed.data.accountCode,
      parsed.data.accountName,
      parsed.data.accountType,
      parsed.data.parentAccountId || null,
      parsed.data.normalBalance,
      Boolean(parsed.data.isControlAccount),
      parsed.data.description || null
    ]);
    res.status(201).json({ success: true, data: r.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Account code already exists in this company.' });
    throw err;
  }
});

// =========================================================
// FISCAL PERIODS
// =========================================================
const fiscalPeriodSchema = z.object({
  periodName: z.string().trim().min(1).max(100),
  startDate: z.string().min(1),
  endDate: z.string().min(1)
});

router.get('/fiscal-periods', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const result = await withCompanyReadOnlyTransaction(companyId, client => client.query(`
    SELECT * FROM public.erp_fiscal_periods
    WHERE company_id = $1
    ORDER BY start_date DESC
  `, [companyId]));
  res.json({ success: true, data: result.rows });
});

router.post('/fiscal-periods', async (req, res) => {
  const parsed = fiscalPeriodSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  try {
    const r = await query(`
      INSERT INTO public.erp_fiscal_periods (company_id, period_name, start_date, end_date, status)
      VALUES ($1, $2, $3::date, $4::date, 'OPEN')
      RETURNING *
    `, [req.companyAuth.company_id, parsed.data.periodName, parsed.data.startDate, parsed.data.endDate]);
    res.status(201).json({ success: true, data: r.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Fiscal period already exists.' });
    if (err.code === '23514') return res.status(400).json({ error: 'End date must be on or after start date.' });
    throw err;
  }
});

// =========================================================
// JOURNAL ENTRIES (Double-entry, Transaction-safe)
// =========================================================
const journalSchema = z.object({
  fiscalPeriodId: z.string().uuid().nullable().optional(),
  journalDate: z.string().optional(),
  referenceNumber: z.string().max(100).nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
  lines: z.array(z.object({
    accountId: z.string().uuid(),
    description: z.string().max(1000).nullable().optional(),
    debit: z.number().min(0).default(0),
    credit: z.number().min(0).default(0),
    partyId: z.string().uuid().nullable().optional(),
    branchId: z.string().uuid().nullable().optional()
  })).min(2)
});

router.get('/journal-entries', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const result = await withCompanyReadOnlyTransaction(companyId, client => client.query(`
    SELECT * FROM public.erp_journal_entries
    WHERE company_id = $1
    ORDER BY journal_date DESC, created_at DESC
    LIMIT 100
  `, [companyId]));
  res.json({ success: true, data: result.rows });
});

router.post('/journal-entries', async (req, res) => {
  const parsed = journalSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const balanceCheck = validateBalancedJournalLines(parsed.data.lines);
  if (!balanceCheck.valid) return res.status(400).json({ error: balanceCheck.error, code: 'UNBALANCED_JOURNAL' });

  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [companyId]);
    const journalNumber = await nextDocumentNumber(client, { companyId, moduleKey: 'journal_entry' });
    const jeRes = await client.query(`
      INSERT INTO public.erp_journal_entries (
        company_id, fiscal_period_id, journal_number, journal_date, reference_number,
        description, status, total_debit, total_credit, created_by_membership_id
      )
      VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5, $6, 'DRAFT', $7, $8, $9)
      RETURNING *
    `, [
      companyId,
      parsed.data.fiscalPeriodId || null,
      journalNumber,
      parsed.data.journalDate || null,
      parsed.data.referenceNumber || null,
      parsed.data.description || null,
      balanceCheck.totalDebit,
      balanceCheck.totalCredit,
      membershipId
    ]);
    const je = jeRes.rows[0];

    const lines = [];
    for (const line of parsed.data.lines) {
      const lRes = await client.query(`
        INSERT INTO public.erp_journal_entry_lines (
          company_id, journal_entry_id, account_id, description, debit, credit, party_id, branch_id
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *
      `, [companyId, je.id, line.accountId, line.description || null, line.debit, line.credit, line.partyId || null, line.branchId || null]);
      lines.push(lRes.rows[0]);
    }

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'JOURNAL_CREATE',
      moduleKey: 'accounting',
      entityType: 'erp_journal_entries',
      entityId: je.id,
      newValues: { journal_number: journalNumber, total_debit: balanceCheck.totalDebit },
      req
    });

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { ...je, lines } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

router.post('/journal-entries/:id/post', async (req, res) => {
  if (!uuidSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'Invalid journal entry ID.' });
  const companyId = req.companyAuth.company_id;
  const membershipId = req.companyAuth.membership_id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [companyId]);
    const jeRes = await client.query(
      `SELECT * FROM public.erp_journal_entries WHERE company_id = $1 AND id = $2 FOR UPDATE`,
      [companyId, req.params.id]
    );
    if (!jeRes.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Journal entry not found.' });
    }
    const je = jeRes.rows[0];
    if (je.status !== 'DRAFT') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Journal entry cannot be posted from status ${je.status}.` });
    }
    if (je.fiscal_period_id) {
      const fp = await client.query(
        `SELECT status FROM public.erp_fiscal_periods WHERE company_id = $1 AND id = $2`,
        [companyId, je.fiscal_period_id]
      );
      if (fp.rowCount && fp.rows[0].status !== 'OPEN') {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Fiscal period is closed.' });
      }
    }

    const updated = await client.query(`
      UPDATE public.erp_journal_entries
      SET status = 'POSTED', posted_by_membership_id = $2, posted_at = NOW(), updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `, [je.id, membershipId]);

    await logCompanyAudit(client, {
      companyId,
      membershipId,
      actionKey: 'JOURNAL_POST',
      moduleKey: 'accounting',
      entityType: 'erp_journal_entries',
      entityId: je.id,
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

// =========================================================
// PAYMENTS & TAX RATES
// =========================================================
router.get('/payments', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const result = await withCompanyReadOnlyTransaction(companyId, client => client.query(`
    SELECT * FROM public.erp_payments
    WHERE company_id = $1
    ORDER BY payment_date DESC, created_at DESC
    LIMIT 100
  `, [companyId]));
  res.json({ success: true, data: result.rows });
});

router.get('/tax-rates', async (req, res) => {
  const companyId = req.companyAuth.company_id;
  const result = await withCompanyReadOnlyTransaction(companyId, client => client.query(`
    SELECT * FROM public.erp_tax_rates
    WHERE company_id = $1
    ORDER BY tax_code ASC
  `, [companyId]));
  res.json({ success: true, data: result.rows });
});

export default router;

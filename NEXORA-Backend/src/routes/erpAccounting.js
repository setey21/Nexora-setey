import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireCompanyAuth, logCompanyAudit } from '../middleware/companyAuth.js';
import { hasCompanyPermission } from './company.js';
import { journalBalanceError, summarizeFinancialPosition } from '../services/financialPosition.js';
import { withCompanyReadOnlyTransaction, withCompanyTransaction } from '../database/transaction.js';
import { ensureDefaultChartOfAccounts } from '../services/chartOfAccounts.js';

const router = Router();
router.use(requireCompanyAuth);

const journalSchema = z.object({
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().trim().min(3).max(500),
  lines: z.array(z.object({
    accountId: z.string().uuid(),
    description: z.string().trim().max(300).optional(),
    debit: z.number().finite().nonnegative(),
    credit: z.number().finite().nonnegative()
  })).min(2).max(100)
});

function validDate(value) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function financialGroup(accountCode, accountName, accountType) {
  const code = String(accountCode || '');
  const name = String(accountName || '').toUpperCase();
  if (/^1000|^1010|CASH|BANK/.test(code + ' ' + name)) return 'CASH_AND_BANK';
  if (/^1100|RECEIVABLE/.test(code + ' ' + name)) return 'ACCOUNTS_RECEIVABLE';
  if (/^2000|PAYABLE/.test(code + ' ' + name)) return 'ACCOUNTS_PAYABLE';
  if (/^2100|TAX PAYABLE|CURRENT LIABILITY/.test(code + ' ' + name)) return 'CURRENT_LIABILITY';
  if (/^2300|LONG.term|LONG TERM/.test(code + ' ' + name)) return 'LONG_TERM_LIABILITY';
  if (/^3000|OWNER.*CAPITAL/.test(code + ' ' + name)) return 'OWNER_CAPITAL';
  if (/^3100|RETAINED/.test(code + ' ' + name)) return 'RETAINED_EARNINGS';
  if (/^1500|NON.CURRENT|PROPERTY|EQUIPMENT/.test(code + ' ' + name)) return 'NON_CURRENT_ASSET';
  if (accountType === 'ASSET') return 'CURRENT_ASSET';
  if (accountType === 'REVENUE') return 'REVENUE';
  if (accountType === 'EXPENSE') return 'EXPENSE';
  return 'CURRENT_LIABILITY';
}

router.get('/financial-position/accounts', async (req, res) => {
  const result = await withCompanyReadOnlyTransaction(req.companyAuth.company_id, async client => {
    if (!await hasCompanyPermission(req, 'report-financial-position.view', client)) {
      return { authorized: false };
    }
    const accounts = await client.query(`
      SELECT id, account_code, account_name, account_type
      FROM public.erp_chart_of_accounts
      WHERE company_id = $1 AND status = 'ACTIVE'
      ORDER BY account_code
    `, [req.companyAuth.company_id]);
    return { authorized: true, rows: accounts.rows };
  });
  if (!result.authorized) {
    return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
  }
  res.json({
    success: true,
    data: result.rows.map(row => ({
      ...row,
      financial_group: financialGroup(row.account_code, row.account_name, row.account_type)
    }))
  });
});

router.post('/financial-position/accounts/initialize', async (req, res) => {
  const result = await withCompanyTransaction(req.companyAuth.company_id, async client => {
    if (!await hasCompanyPermission(req, 'report-financial-position.create', client)) {
      return { authorized: false };
    }
    const createdCount = await ensureDefaultChartOfAccounts(client, req.companyAuth.company_id);
    if (createdCount > 0) {
      await logCompanyAudit(client, {
        companyId: req.companyAuth.company_id,
        membershipId: req.companyAuth.membership_id,
        actionKey: 'FINANCIAL_CHART_OF_ACCOUNTS_INITIALIZED',
        moduleKey: 'report-financial-position',
        entityType: 'erp_chart_of_accounts',
        newValues: { createdCount },
        req
      });
    }
    return { authorized: true, createdCount };
  });
  if (!result.authorized) {
    return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
  }
  res.json({
    success: true,
    data: { createdCount: result.createdCount, alreadyInitialized: result.createdCount === 0 }
  });
});

router.get('/financial-position', async (req, res) => {
  const asOfDate = req.query.asOfDate ? String(req.query.asOfDate) : new Date().toISOString().slice(0, 10);
  if (!validDate(asOfDate)) return res.status(400).json({ error: 'Invalid report as-of date.' });
  const companyId = req.companyAuth.company_id;
  const result = await withCompanyReadOnlyTransaction(companyId, async client => {
    if (!await hasCompanyPermission(req, 'report-financial-position.view', client)) {
      return { authorized: false };
    }
    const accountsResult = await client.query(`
      SELECT a.id, a.account_code, a.account_name, a.account_type,
             COALESCE(SUM(CASE WHEN e.id IS NULL THEN 0 ELSE l.debit END), 0) AS debit,
             COALESCE(SUM(CASE WHEN e.id IS NULL THEN 0 ELSE l.credit END), 0) AS credit
      FROM public.erp_chart_of_accounts a
      LEFT JOIN public.erp_journal_entry_lines l
        ON l.company_id = a.company_id AND l.account_id = a.id
      LEFT JOIN public.erp_journal_entries e
        ON e.company_id = l.company_id AND e.id = l.journal_entry_id
        AND e.status = 'POSTED' AND e.journal_date <= $2::date
      WHERE a.company_id = $1 AND a.status = 'ACTIVE'
      GROUP BY a.id
      ORDER BY a.account_code
    `, [companyId, asOfDate]);
    const countResult = await client.query(`
      SELECT COUNT(*)::int AS count
      FROM public.erp_journal_entries
      WHERE company_id = $1 AND status = 'POSTED' AND journal_date <= $2::date
    `, [companyId, asOfDate]);
    const ledgerAccounts = accountsResult.rows.map(account => ({
      ...account,
      financial_group: financialGroup(account.account_code, account.account_name, account.account_type)
    }));
    return {
      authorized: true,
      data: {
        ...summarizeFinancialPosition(ledgerAccounts, countResult.rows[0].count, asOfDate),
        accounts: ledgerAccounts.map(({ id, account_code, account_name, account_type }) => ({
          id,
          code: account_code,
          name: account_name,
          type: account_type,
          group: financialGroup(account_code, account_name, account_type)
        }))
      }
    };
  });
  if (!result.authorized) {
    return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
  }
  res.json({
    success: true,
    data: result.data
  });
});

router.post('/financial-position/journal-entries', async (req, res) => {
  const parsed = journalSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const input = parsed.data;
  if (!validDate(input.entryDate)) return res.status(400).json({ error: 'Invalid journal entry date.' });
  const balanceError = journalBalanceError(input.lines);
  if (balanceError) return res.status(400).json({ error: balanceError });
  const accountIds = input.lines.map(line => line.accountId);
  if (new Set(accountIds).size !== accountIds.length) {
    return res.status(400).json({ error: 'Select each account only once per journal entry.' });
  }

  const companyId = req.companyAuth.company_id;
  const outcome = await withCompanyTransaction(companyId, async client => {
    if (!await hasCompanyPermission(req, 'report-financial-position.create', client)) {
      return { type: 'forbidden' };
    }
    const accounts = await client.query(`
      SELECT id FROM public.erp_chart_of_accounts
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND status = 'ACTIVE'
      FOR SHARE
    `, [companyId, accountIds]);
    if (accounts.rowCount !== accountIds.length) {
      return { type: 'invalid-accounts' };
    }

    const id = randomUUID();
    const journalNumber = `JE-${id.slice(0, 8).toUpperCase()}`;
    const totalDebit = input.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0).toFixed(4);
    const totalCredit = input.lines.reduce((sum, line) => sum + Number(line.credit || 0), 0).toFixed(4);
    await client.query(`
      INSERT INTO public.erp_journal_entries (
        id, company_id, journal_number, journal_date, description, status,
        total_debit, total_credit, created_by_membership_id, posted_by_membership_id, posted_at
      )
      VALUES ($1, $2, $3, $4::date, $5, 'POSTED', $6, $7, $8, $8, NOW())
    `, [id, companyId, journalNumber, input.entryDate, input.description,
      totalDebit, totalCredit, req.companyAuth.membership_id]);

    for (const line of input.lines) {
      await client.query(`
        INSERT INTO public.erp_journal_entry_lines (
          company_id, journal_entry_id, account_id, description, debit, credit
        )
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [
        companyId, id, line.accountId, line.description || null,
        line.debit.toFixed(4), line.credit.toFixed(4)
      ]);
    }

    await logCompanyAudit(client, {
      companyId,
      membershipId: req.companyAuth.membership_id,
      actionKey: 'FINANCIAL_JOURNAL_POSTED',
      moduleKey: 'report-financial-position',
      entityType: 'erp_journal_entries',
      entityId: id,
      newValues: { journalNumber, entryDate: input.entryDate, lineCount: input.lines.length },
      req
    });
    return {
      type: 'created',
      data: { id, journalNumber, entryDate: input.entryDate, status: 'POSTED' }
    };
  });
  if (outcome.type === 'forbidden') {
    return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
  }
  if (outcome.type === 'invalid-accounts') {
    return res.status(400).json({ error: 'One or more accounts are inactive or do not belong to this company.' });
  }
  res.status(201).json({ success: true, data: outcome.data });
});

export default router;

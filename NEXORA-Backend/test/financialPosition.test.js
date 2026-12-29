import test from 'node:test';
import assert from 'node:assert/strict';
import { journalBalanceError, summarizeFinancialPosition } from '../src/services/financialPosition.js';

test('financial position derives balanced totals and cumulative earnings', () => {
  const accounts = [
    { account_type: 'ASSET', financial_group: 'CASH_AND_BANK', debit: '1250', credit: '0' },
    { account_type: 'ASSET', financial_group: 'ACCOUNTS_RECEIVABLE', debit: '300', credit: '0' },
    { account_type: 'LIABILITY', financial_group: 'ACCOUNTS_PAYABLE', debit: '0', credit: '200' },
    { account_type: 'EQUITY', financial_group: 'OWNER_CAPITAL', debit: '0', credit: '1000' },
    { account_type: 'REVENUE', financial_group: 'REVENUE', debit: '0', credit: '500' },
    { account_type: 'EXPENSE', financial_group: 'EXPENSE', debit: '150', credit: '0' }
  ];

  const report = summarizeFinancialPosition(accounts, 3, '2026-12-27');
  assert.equal(report.totals.totalAssets, 1550);
  assert.equal(report.totals.totalLiabilities, 200);
  assert.equal(report.totals.ownerCapital, 1000);
  assert.equal(report.totals.retainedEarnings, 350);
  assert.equal(report.totals.totalEquity, 1350);
  assert.equal(report.totals.balanceDifference, 0);
  assert.equal(report.totals.receivables, 300);
  assert.equal(report.totals.payables, 200);
});

test('empty ledger is explicitly reported instead of looking populated', () => {
  const report = summarizeFinancialPosition([], 0, '2026-12-27');
  assert.equal(report.totals.totalAssets, 0);
  assert.match(report.rows[0].status, /No posted ledger entries/);
});

test('journal lines must be positive, one-sided, four-decimal and balanced', () => {
  assert.equal(journalBalanceError([{ debit: 100, credit: 0 }, { debit: 0, credit: 100 }]), null);
  assert.equal(journalBalanceError([{ debit: 100, credit: 0 }, { debit: 0, credit: 99 }]), 'Journal debits and credits must balance.');
  assert.match(journalBalanceError([{ debit: 10, credit: 1 }, { debit: 0, credit: 11 }]), /not both/);
  assert.match(journalBalanceError([{ debit: 1.00001, credit: 0 }, { debit: 0, credit: 1.00001 }]), /four decimal places/);
});

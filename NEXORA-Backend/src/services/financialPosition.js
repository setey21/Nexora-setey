export function summarizeFinancialPosition(accounts, postedEntryCount, asOfDate) {
  const balance = account => Number(account.debit || 0) - Number(account.credit || 0);
  const accountBalance = (group, normal) => accounts
    .filter(account => account.financial_group === group)
    .reduce((sum, account) => sum + (normal === 'DEBIT' ? balance(account) : -balance(account)), 0);
  const balancesByType = type => accounts
    .filter(account => account.account_type === type)
    .reduce((sum, account) => sum + (type === 'ASSET' || type === 'EXPENSE' ? balance(account) : -balance(account)), 0);
  const totalAssets = balancesByType('ASSET');
  const currentAssets = accounts
    .filter(account => account.account_type === 'ASSET' && account.financial_group !== 'NON_CURRENT_ASSET')
    .reduce((sum, account) => sum + balance(account), 0);
  const nonCurrentAssets = accounts
    .filter(account => account.account_type === 'ASSET' && account.financial_group === 'NON_CURRENT_ASSET')
    .reduce((sum, account) => sum + balance(account), 0);
  const currentLiabilities = accountBalance('CURRENT_LIABILITY', 'CREDIT');
  const longTermLiabilities = accountBalance('LONG_TERM_LIABILITY', 'CREDIT');
  const totalLiabilities = balancesByType('LIABILITY');
  const ownerCapital = accountBalance('OWNER_CAPITAL', 'CREDIT');
  const postedRetainedEarnings = accountBalance('RETAINED_EARNINGS', 'CREDIT');
  const currentEarnings = balancesByType('REVENUE') - balancesByType('EXPENSE');
  const retainedEarnings = postedRetainedEarnings + currentEarnings;
  const totalEquity = balancesByType('EQUITY') + currentEarnings;
  const cashAndBank = accountBalance('CASH_AND_BANK', 'DEBIT');
  const receivables = accountBalance('ACCOUNTS_RECEIVABLE', 'DEBIT');
  const payables = accountBalance('ACCOUNTS_PAYABLE', 'CREDIT');
  const status = postedEntryCount
    ? `From ${postedEntryCount} posted journal entr${postedEntryCount === 1 ? 'y' : 'ies'} through ${asOfDate}`
    : 'No posted ledger entries; enter approved opening balances to populate this report';

  const rows = [
    { section: 'Assets', account: 'Current Assets', balance: currentAssets, status },
    { section: 'Assets', account: 'Non-current Assets', balance: nonCurrentAssets, status },
    { section: 'Assets', account: 'Total Assets', balance: totalAssets, status },
    { section: 'Liabilities', account: 'Current Liabilities', balance: currentLiabilities, status },
    { section: 'Liabilities', account: 'Long-term Liabilities', balance: longTermLiabilities, status },
    { section: 'Liabilities', account: 'Total Liabilities', balance: totalLiabilities, status },
    { section: 'Equity', account: "Owner's Capital", balance: ownerCapital, status },
    { section: 'Equity', account: 'Retained Earnings', balance: retainedEarnings, status },
    { section: 'Equity', account: 'Total Equity', balance: totalEquity, status },
    { section: 'Financial Balances', account: 'Cash and Bank', balance: cashAndBank, status },
    { section: 'Financial Balances', account: 'Accounts Receivable', balance: receivables, status },
    { section: 'Financial Balances', account: 'Accounts Payable', balance: payables, status }
  ];

  return {
    asOfDate,
    postedEntryCount,
    rows,
    totals: {
      currentAssets,
      nonCurrentAssets,
      totalAssets,
      currentLiabilities,
      longTermLiabilities,
      totalLiabilities,
      ownerCapital,
      retainedEarnings,
      totalEquity,
      cashAndBank,
      receivables,
      payables,
      balanceDifference: totalAssets - totalLiabilities - totalEquity
    }
  };
}

export function journalBalanceError(lines) {
  if (!Array.isArray(lines) || lines.length < 2) return 'At least two journal lines are required.';
  let debit = 0;
  let credit = 0;
  for (const line of lines) {
    const lineDebit = Number(line.debit || 0);
    const lineCredit = Number(line.credit || 0);
    if (!Number.isFinite(lineDebit) || !Number.isFinite(lineCredit)
      || lineDebit < 0 || lineCredit < 0
      || (lineDebit > 0 && lineCredit > 0)
      || (lineDebit === 0 && lineCredit === 0)) {
      return 'Each journal line must have a positive debit or credit, but not both.';
    }
    if (Math.abs(lineDebit * 10000 - Math.round(lineDebit * 10000)) > 0.000001
      || Math.abs(lineCredit * 10000 - Math.round(lineCredit * 10000)) > 0.000001) {
      return 'Journal amounts can have no more than four decimal places.';
    }
    debit += Math.round(lineDebit * 10000);
    credit += Math.round(lineCredit * 10000);
  }
  return debit === credit ? null : 'Journal debits and credits must balance.';
}

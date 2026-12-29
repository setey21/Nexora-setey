const defaultAccounts = [
  ['1000', 'Cash on Hand', 'ASSET'],
  ['1010', 'Bank Accounts', 'ASSET'],
  ['1100', 'Accounts Receivable', 'ASSET'],
  ['1200', 'Inventory', 'ASSET'],
  ['1300', 'Prepaid Expenses', 'ASSET'],
  ['1500', 'Property and Equipment', 'ASSET'],
  ['1590', 'Accumulated Depreciation', 'ASSET'],
  ['2000', 'Accounts Payable', 'LIABILITY'],
  ['2100', 'Tax Payable', 'LIABILITY'],
  ['2300', 'Long-term Loans Payable', 'LIABILITY'],
  ['3000', "Owner's Capital", 'EQUITY'],
  ['3100', 'Retained Earnings', 'EQUITY'],
  ['4000', 'Sales Revenue', 'REVENUE'],
  ['4100', 'Other Income', 'REVENUE'],
  ['5000', 'Cost of Goods Sold', 'EXPENSE'],
  ['6000', 'Operating Expenses', 'EXPENSE']
];

export async function ensureDefaultChartOfAccounts(client, companyId) {
  const result = await client.query(`
    INSERT INTO public.erp_chart_of_accounts (
      company_id, account_code, account_name, account_type, normal_balance, is_system_account, status
    )
    SELECT $1, account_code, account_name, account_type,
           CASE WHEN account_type IN ('ASSET','EXPENSE') THEN 'DEBIT' ELSE 'CREDIT' END,
           TRUE, 'ACTIVE'
    FROM UNNEST($2::text[], $3::text[], $4::text[])
      AS seed(account_code, account_name, account_type)
    ON CONFLICT (company_id, account_code) DO NOTHING
    RETURNING id
  `, [
    companyId,
    defaultAccounts.map(([code]) => code),
    defaultAccounts.map(([, name]) => name),
    defaultAccounts.map(([, , type]) => type)
  ]);
  return result.rowCount;
}

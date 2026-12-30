import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('sales route exposes confirm, cancel and return endpoints', async () => {
  const source = await readFile(
    new URL('../src/routes/erpSales.js', import.meta.url),
    'utf8'
  );
  assert.match(source, /router\.post\('\/sales\/:id\/confirm'/);
  assert.match(source, /router\.post\('\/sales\/:id\/cancel'/);
  assert.match(source, /router\.post\('\/sales\/:id\/return'/);
  assert.match(source, /RETURN_QUANTITY_EXCEEDED/);
});

test('goods receiving validates remaining purchase-order quantities', async () => {
  const source = await readFile(
    new URL('../src/routes/erpProcurement.js', import.meta.url),
    'utf8'
  );
  assert.match(source, /EXCEEDS_PURCHASE_ORDER_QUANTITY/);
  assert.match(source, /FOR UPDATE/);
  assert.match(source, /received_quantity = received_quantity \+ \$4/);
});

test('ERP read and mutation routes enforce company module permission checks', async () => {
  for (const file of [
    'erpSales.js',
    'erpProcurement.js',
    'erpWarehouse.js',
    'erpInventory.js'
  ]) {
    const source = await readFile(
      new URL(`../src/routes/${file}`, import.meta.url),
      'utf8'
    );
    assert.match(source, /hasCompanyPermission/);
    assert.match(source, /PERMISSION_DENIED/);
  }
});

test('employee party API lists public.erp_parties employees and frontend refreshes after mutations', async () => {
  const partySource = await readFile(
    new URL('../src/routes/erpParties.js', import.meta.url),
    'utf8'
  );
  const frontendSource = await readFile(
    new URL('../../NEXORA/src/pages/SystemLibrary.jsx', import.meta.url),
    'utf8'
  );
  const authSource = await readFile(
    new URL('../../NEXORA/src/services/authApi.js', import.meta.url),
    'utf8'
  );

  assert.match(partySource, /FROM public\.erp_parties AS ep/);
  assert.match(partySource, /party_type = \$2|ep\.party_type = \$2/);
  assert.match(authSource, /cache:\s*'no-store'/);
  assert.ok((frontendSource.match(/setRefreshVersion\(/g) || []).length >= 5);
});

test('cash sales UI loads live stock, store and customer references', async () => {
  const frontendSource = await readFile(
    new URL('../../NEXORA/src/pages/GenericModule.jsx', import.meta.url),
    'utf8'
  );
  const authSource = await readFile(
    new URL('../../NEXORA/src/services/authApi.js', import.meta.url),
    'utf8'
  );

  assert.match(frontendSource, /getCompanyStockBalances/);
  assert.match(frontendSource, /remoteStockBalances/);
  assert.match(frontendSource, /Select an active customer for this sale/);
  assert.match(frontendSource, /Select an active store for this sale/);
  assert.match(frontendSource, /const items = remoteItems\.filter/);
  assert.doesNotMatch(frontendSource, /Insufficient stock for \$\{item\} at \$\{stockStore\}/);
  assert.match(authSource, /\/api\/v1\/company\/stock-balances/);
});

test('trade element finder distinguishes no items from no search matches', async () => {
  const source = await readFile(
    new URL('../../NEXORA/src/components/TradeElements.jsx', import.meta.url),
    'utf8'
  );
  assert.match(source, /No active items or products for this company/);
  assert.match(source, /No matching trade elements/);
});

test('cash sales uses live stores, server vouchers and duplicate-submit protection', async () => {
  const frontendSource = await readFile(
    new URL('../../NEXORA/src/pages/GenericModule.jsx', import.meta.url),
    'utf8'
  );

  assert.match(frontendSource, /Pending server generation/);
  assert.match(frontendSource, /if \(submitting\) return/);
  assert.match(frontendSource, /\{submitting \? 'Saving\...' : 'Save'\}/);
  assert.match(frontendSource, /const activeStoreNames = \(serverData\.stores \|\| \[\]\)/);
  assert.match(frontendSource, /Amount Paid must cover the Cash Sales total/);
  assert.match(frontendSource, /Overpayment is blocked until exchange-liability accounting is configured/);
  assert.match(frontendSource, /\['cash-sales', 'credit-sales'\]\.includes\(moduleKey\)/);
});

test('cash sale backend validates payment, tax and duplicate lines', async () => {
  const source = await readFile(
    new URL('../src/routes/erpSales.js', import.meta.url),
    'utf8'
  );

  assert.match(source, /AMOUNT_PAID_REQUIRED/);
  assert.match(source, /INSUFFICIENT_PAYMENT/);
  assert.match(source, /ZERO_VALUE_CASH_SALE/);
  assert.doesNotMatch(source, /unitPrice:\s*z\.number|tax:\s*z\.number/);
  assert.match(source, /Duplicate trade elements must be merged into one sales line/);
  assert.match(source, /calculateSaleTotals/);
  assert.match(source, /taxable \* taxRate \/ 100/);
});

test('cash sale totals calculate percentage tax after discount', async () => {
  const { calculateSaleTotals } = await import('../src/routes/erpSales.js');
  const totals = calculateSaleTotals([{
    itemId: '00000000-0000-4000-8000-000000000001',
    quantity: 2,
    unitPrice: 100,
    discount: 10,
    tax: 15
  }]);

  assert.equal(totals.subtotal, 200);
  assert.equal(totals.discount, 10);
  assert.equal(totals.tax, 28.5);
  assert.equal(totals.total, 218.5);
});

test('cash sale ignores browser price and tax when item master is authoritative', async () => {
  const {
    resolveAuthoritativeSaleLines,
    calculateAuthoritativeSaleTotals
  } = await import('../src/routes/erpSales.js');
  const client = {
    async query(sql) {
      if (sql.includes('FROM public.erp_items')) {
        return {
          rowCount: 1,
          rows: [{
            id: '00000000-0000-4000-8000-000000000001',
            kind: 'ITEM',
            status: 'ACTIVE',
            selling_price: '125.50',
            data: { attributes: { tax: 'VAT 15%' } }
          }]
        };
      }
      if (sql.includes('FROM public.erp_tax_rates')) {
        return { rowCount: 0, rows: [] };
      }
      return { rowCount: 0, rows: [] };
    }
  };

  const lines = await resolveAuthoritativeSaleLines(client, 'company-a', [{
    itemId: '00000000-0000-4000-8000-000000000001',
    quantity: 2,
    unitPrice: 1,
    tax: 1,
    discount: 10
  }]);
  const totals = calculateAuthoritativeSaleTotals(lines);

  assert.equal(lines[0].unitPrice, 125.5);
  assert.equal(lines[0].taxRate, 15);
  assert.equal(lines[0].tax, 36.15);
  assert.equal(totals.total, 277.15);
});

test('cash sale rejects invalid quantities, discounts, tax and cross-company items', async () => {
  const { resolveAuthoritativeSaleLines, parseItemTaxRate } = await import('../src/routes/erpSales.js');
  await assert.rejects(
    () => resolveAuthoritativeSaleLines({
      async query() { return { rowCount: 0, rows: [] }; }
    }, 'company-a', [{
      itemId: '00000000-0000-4000-8000-000000000001',
      quantity: 1
    }]),
    error => error.code === 'INVALID_SALE_ITEM'
  );

  assert.throws(
    () => parseItemTaxRate({ id: 'item-a', data: { attributes: {} } }),
    error => error.code === 'TAX_CONFIGURATION_REQUIRED'
  );
  assert.throws(
    () => parseItemTaxRate({ id: 'item-a', data: { attributes: { tax: 'Unknown Tax' } } }),
    error => error.code === 'INVALID_TAX_CONFIGURATION'
  );

  const client = {
    async query(sql) {
      if (sql.includes('FROM public.erp_items')) {
        return {
          rowCount: 1,
          rows: [{
            id: '00000000-0000-4000-8000-000000000001',
            selling_price: '50',
            data: { attributes: { tax: 'Zero Rated' } }
          }]
        };
      }
      return { rowCount: 0, rows: [] };
    }
  };
  await assert.rejects(
    () => resolveAuthoritativeSaleLines(client, 'company-a', [{
      itemId: '00000000-0000-4000-8000-000000000001',
      quantity: 0
    }]),
    error => error.code === 'INVALID_SALE_QUANTITY'
  );
  await assert.rejects(
    () => resolveAuthoritativeSaleLines(client, 'company-a', [{
      itemId: '00000000-0000-4000-8000-000000000001',
      quantity: 1,
      discount: 51
    }]),
    error => error.code === 'INVALID_DISCOUNT'
  );
});

test('cash sale payment and accounting paths avoid duplicate allocation and preserve source audit', async () => {
  const source = await readFile(
    new URL('../src/routes/erpSales.js', import.meta.url),
    'utf8'
  );
  assert.match(source, /DUPLICATE_SALE_REQUEST/);
  assert.match(source, /pg_advisory_xact_lock/);
  assert.match(source, /existingAllocation/);
  assert.match(source, /FROM public\.erp_payment_allocations pa/);
  assert.match(source, /INSERT INTO public\.erp_payment_allocations/);
  assert.match(source, /ERP_ITEM_MASTER/);
  assert.match(source, /SALE_CONFIRM/);
});

test('Cash Sale transactions set the authenticated company context', async () => {
  const source = await readFile(
    new URL('../src/routes/erpSales.js', import.meta.url),
    'utf8'
  );
  const middleware = await readFile(
    new URL('../src/middleware/companyAuth.js', import.meta.url),
    'utf8'
  );
  assert.ok((source.match(/set_config\('app\.current_company_id'/g) || []).length >= 4);
  assert.match(source, /withCompanyReadOnlyTransaction/);
  assert.match(middleware, /app\.session_token_hash/);
  assert.match(middleware, /app\.current_company_id/);
});

test('cash sale accounting requires verified chart accounts and balanced journal lines', async () => {
  const { validateCashSaleAccountingConfiguration } = await import('../src/routes/erpSales.js');

  assert.throws(
    () => validateCashSaleAccountingConfiguration(
      [{ account_code: '1000', status: 'ACTIVE' }],
      { tax: '15', total: '115' },
      false
    ),
    error => error.code === 'ACCOUNTING_CONFIG_REQUIRED'
  );

  const accounts = [
    { account_code: '1000', status: 'ACTIVE' },
    { account_code: '4000', status: 'ACTIVE' },
    { account_code: '2100', status: 'ACTIVE' }
  ];
  const byCode = validateCashSaleAccountingConfiguration(
    accounts,
    { tax: '15', total: '115' },
    false
  );
  assert.equal(byCode.get('1000').account_code, '1000');
});

test('confirmed cash sale cancellation requires an explicit reversal workflow', async () => {
  const source = await readFile(
    new URL('../src/routes/erpSales.js', import.meta.url),
    'utf8'
  );
  assert.match(source, /CONFIRMED_CASH_SALE_REVERSAL_REQUIRED/);
  assert.match(source, /CASH_EXCHANGE_ACCOUNTING_NOT_CONFIGURED/);
});

test('proposed company runtime role migration is least-privilege and preserves existing policies', async () => {
  const source = await readFile(
    new URL('../database/migrations/PROPOSED_PHASE1_COMPANY_RUNTIME_ROLE.sql', import.meta.url),
    'utf8'
  );
  assert.match(source, /NOBYPASSRLS/);
  assert.match(source, /REVOKE ALL PRIVILEGES ON SCHEMA nexora_super_admin/);
  assert.match(source, /REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA nexora_super_admin/);
  assert.match(source, /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE/);
  assert.match(source, /user_sessions_session_bootstrap/);
  assert.match(source, /current_setting\('app\.session_token_hash', true\)/);
  assert.match(source, /companies_verification_bootstrap/);
  assert.match(source, /app\.company_verification_hash/);
  assert.doesNotMatch(source, /\bSUPERUSER\b/);
  assert.doesNotMatch(source, /nexora_super_admin\.[a-z_]+[\s\S]*TO nexora_company_app/);
});

test('company login and auth-me use session bootstrap and transaction-local company context', async () => {
  const companySource = await readFile(
    new URL('../src/routes/company.js', import.meta.url),
    'utf8'
  );
  const middlewareSource = await readFile(
    new URL('../src/middleware/companyAuth.js', import.meta.url),
    'utf8'
  );

  assert.match(companySource, /app\.session_token_hash/);
  assert.match(companySource, /app\.company_verification_hash/);
  assert.match(companySource, /app\.current_company_id/);
  assert.match(companySource, /router\.get\('\/auth\/me'/);
  assert.match(companySource, /res\.clearCookie\(companyCookie\(\)/);
  assert.match(middlewareSource, /FROM public\.user_sessions/);
  assert.match(middlewareSource, /app\.current_company_id/);
});

test('frontend sends credentials and supports same-origin production API', async () => {
  const source = await readFile(
    new URL('../../NEXORA/src/services/authApi.js', import.meta.url),
    'utf8'
  );
  assert.match(source, /credentials:\s*'include'/);
  assert.match(source, /const url = API_BASE_URL \? `\$\{API_BASE_URL\}\$\{path\}` : path/);
  assert.match(source, /cache:\s*'no-store'/);
});

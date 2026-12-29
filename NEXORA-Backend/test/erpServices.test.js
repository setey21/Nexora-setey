import test from 'node:test';
import assert from 'node:assert/strict';
import { nextDocumentNumber } from '../src/services/documentSequence.js';
import { applyStockMovement } from '../src/services/stockLedger.js';
import { calculateDocumentTotals } from '../src/routes/erpProcurement.js';
import { calculateQuantityDifference } from '../src/routes/erpWarehouse.js';

test('nextDocumentNumber formats sequential document number with prefix and padding', async () => {
  const queries = [];
  const client = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes('SELECT id, prefix, next_number')) {
        return { rowCount: 1, rows: [{ id: 'seq-1', prefix: 'PO', next_number: '7', padding_length: 6 }] };
      }
      return { rowCount: 1, rows: [] };
    }
  };

  const docNo = await nextDocumentNumber(client, {
    companyId: 'comp-1',
    moduleKey: 'purchase_order',
    financialYear: '2026'
  });

  assert.equal(docNo, 'PO-2026-000007');
  assert.equal(queries.length, 3);
  assert.equal(queries[2].params[1], '8');
});

test('applyStockMovement blocks negative stock when not allowed', async () => {
  const client = {
    async query(sql) {
      if (sql.includes('negative_stock_allowed')) {
        return { rowCount: 1, rows: [{ negative_stock_allowed: false }] };
      }
      if (sql.includes('SELECT id, quantity, unit_cost')) {
        return { rowCount: 1, rows: [{ id: 'bal-1', quantity: '3.0000', unit_cost: '10.0000' }] };
      }
      return { rowCount: 1, rows: [] };
    }
  };

  await assert.rejects(
    () => applyStockMovement(client, {
      companyId: 'comp-1',
      storeId: 'store-1',
      itemId: 'item-1',
      quantityDelta: -5,
      documentType: 'SALE',
      movementType: 'OUT'
    }),
    err => err.code === 'INSUFFICIENT_STOCK' && err.status === 409
  );
});

test('applyStockMovement updates weighted average cost on stock receipt', async () => {
  let updatedBalance = null;
  const client = {
    async query(sql, params) {
      if (sql.includes('negative_stock_allowed')) {
        return { rowCount: 1, rows: [{ negative_stock_allowed: false }] };
      }
      if (sql.includes('SELECT id, quantity, unit_cost')) {
        return { rowCount: 1, rows: [{ id: 'bal-1', quantity: '10.0000', unit_cost: '100.0000' }] };
      }
      if (sql.includes('UPDATE public.erp_stock_balances')) {
        updatedBalance = { quantity: params[1], unitCost: params[2] };
        return { rowCount: 1, rows: [] };
      }
      if (sql.includes('INSERT INTO public.erp_stock_movements')) {
        return { rowCount: 1, rows: [{ id: 'mov-1', quantity_delta: params[6], balance_after: params[7] }] };
      }
      return { rowCount: 1, rows: [] };
    }
  };

  const result = await applyStockMovement(client, {
    companyId: 'comp-1',
    storeId: 'store-1',
    itemId: 'item-1',
    quantityDelta: 10,
    unitCost: 120,
    documentType: 'GOODS_RECEIPT',
    movementType: 'IN'
  });

  assert.equal(updatedBalance.quantity, 20);
  assert.equal(updatedBalance.unitCost, 110);
  assert.equal(result.balance.quantity, 20);
  assert.equal(result.balance.unitCost, 110);
});

test('calculateDocumentTotals computes subtotal, discount, tax, and total on the server', () => {
  const result = calculateDocumentTotals([
    { quantity: 2, unitPrice: 100, discount: 10, tax: 28.5 },
    { quantity: 1, unitPrice: 50, discount: 0, tax: 7.5 }
  ], 'unitPrice');

  assert.equal(result.subtotal, 250);
  assert.equal(result.discount, 10);
  assert.equal(result.tax, 36);
  assert.equal(result.total, 276);
  assert.equal(result.lines[0].lineTotal, 218.5);
  assert.equal(result.lines[1].lineTotal, 57.5);
});

test('calculateQuantityDifference computes exact gains and losses', () => {
  assert.equal(calculateQuantityDifference(10, 13.5), 3.5);
  assert.equal(calculateQuantityDifference(10, 7.25), -2.75);
  assert.equal(calculateQuantityDifference(5, 5), 0);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { parseErpItemMasterInput, serializeErpItemMaster } from '../src/services/erpItemMaster.js';

test('master input normalizes code, status, typed fields, and supported attributes', () => {
  const result = parseErpItemMasterInput({
    code: ' item-01 ',
    name: ' Sample item ',
    category: 'Consumables',
    uom: 'Piece',
    sellingPrice: '12.50',
    purchasePrice: '',
    status: 'Active',
    trackInventory: true,
    barcode: '12345',
    company_id: 'untrusted'
  }, 'ITEM');

  assert.equal(result.success, true);
  assert.equal(result.data.code, 'ITEM-01');
  assert.equal(result.data.name, 'Sample item');
  assert.equal(result.data.categoryName, 'Consumables');
  assert.equal(result.data.unitName, 'Piece');
  assert.equal(result.data.sellingPrice, '12.50');
  assert.equal(result.data.purchasePrice, null);
  assert.equal(result.data.trackInventory, true);
  assert.deepEqual(result.data.attributes, { barcode: '12345' });
});

test('master input rejects negative and over-precision prices', () => {
  for (const sellingPrice of ['-1', '1.234']) {
    const result = parseErpItemMasterInput({ code: 'ITEM-02', name: 'Item', sellingPrice }, 'ITEM');
    assert.equal(result.success, false);
  }
});

test('services are never allowed to track physical inventory', () => {
  const valid = parseErpItemMasterInput({ code: 'SERV-01', name: 'Consulting' }, 'SERVICE');
  const invalid = parseErpItemMasterInput({
    code: 'SERV-02',
    name: 'Delivery',
    trackInventory: true
  }, 'SERVICE');

  assert.equal(valid.success, true);
  assert.equal(valid.data.trackInventory, false);
  assert.equal(invalid.success, false);
});

test('database records map typed columns and status to the frontend shape', () => {
  const item = serializeErpItemMaster({
    id: 'item-id',
    code: 'ITEM-03',
    name: 'Legacy Item',
    data: { barcode: '54321' },
    status: 'INACTIVE',
    description: 'Old JSONB description',
    category_name: 'General',
    unit_name: 'Piece',
    selling_price: '19.95',
    purchase_price: null,
    track_inventory: true,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-02T00:00:00.000Z')
  });

  assert.equal(item.barcode, '54321');
  assert.equal(item.sellingPrice, '19.95');
  assert.equal(item.purchasePrice, '');
  assert.equal(item.state, 'Inactive');
});

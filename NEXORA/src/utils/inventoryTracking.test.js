import test from 'node:test';
import assert from 'node:assert/strict';
import { itemTracksInventory, lineTracksInventory } from './inventoryTracking.js';

test('services are never treated as inventory-tracked sales lines', () => {
  const data = { services: [{ code: 'SVC-1', name: 'Annual Maintenance' }] };
  assert.equal(lineTracksInventory({ item: 'Annual Maintenance', itemKey: 'service:SVC-1' }, data), false);
  assert.equal(lineTracksInventory({ item: 'Annual Maintenance' }, data), false);
  assert.equal(itemTracksInventory({ type: 'Service', trackInventory: true }), false);
});

test('stock items stay tracked unless explicitly configured otherwise', () => {
  assert.equal(lineTracksInventory({ item: 'Chair', itemKey: 'item:CHAIR-1' }, { items: [{ code: 'CHAIR-1', name: 'Chair' }] }), true);
  assert.equal(itemTracksInventory({ type: 'Product', trackInventory: false }), false);
  assert.equal(lineTracksInventory({ item: 'Unknown', itemKey: 'item:UNKNOWN' }, {}), true);
});

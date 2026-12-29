function tradeElementKey(item, fallbackType) {
  const type = String(item.itemType || item.type || fallbackType || 'item').toLowerCase();
  const id = item.id || item.code || item.name || item.fullName || '';
  return `${type}:${String(id)}`;
}

function tradeElementName(item) {
  return item.name || item.fullName || item.organizationName || item.tradeName || item.code || '';
}

export function itemTracksInventory(item, itemKey = '') {
  const keyType = String(itemKey).split(':', 1)[0].toLowerCase();
  const type = String(item?.itemType || item?.type || keyType).toLowerCase();
  return type !== 'service' && item?.trackInventory !== false && item?.track_inventory !== false;
}

export function lineTracksInventory(line, data) {
  const items = [
    ...(data.items || []).map(item => ({ item, fallbackType: 'Item' })),
    ...(data.products || []).map(item => ({ item, fallbackType: 'Product' })),
    ...(data.services || []).map(item => ({ item, fallbackType: 'Service' }))
  ];
  const itemKey = String(line.itemKey || '');
  const selected = itemKey
    ? items.find(entry => tradeElementKey(entry.item, entry.fallbackType) === itemKey)
    : items.find(entry => tradeElementName(entry.item) === line.item);
  if (!selected && itemKey.split(':', 1)[0].toLowerCase() === 'service') return false;
  if (!selected) return true;
  return itemTracksInventory(selected.item, itemKey || tradeElementKey(selected.item, selected.fallbackType));
}

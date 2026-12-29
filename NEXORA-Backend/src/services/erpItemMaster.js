import { z } from 'zod';

const allowedAttributes = ['barcode', 'tax', 'priceType', 'localCode', 'internationalCode'];
const decimalInput = z.preprocess(value => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') return value.trim();
  return value;
}, z.union([
  z.number().finite().min(0).max(9999999999999999.99),
  z.string().regex(/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/, 'Enter a non-negative amount with up to 2 decimal places.')
]).nullable());

const masterSchema = z.object({
  code: z.string().trim().min(1, 'Code is required.').max(100),
  name: z.string().trim().min(1, 'Name is required.').max(255),
  description: z.string().trim().max(10000).default(''),
  categoryName: z.string().trim().max(100).default(''),
  unitName: z.string().trim().max(50).default(''),
  sellingPrice: decimalInput.default(null),
  purchasePrice: decimalInput.default(null),
  trackInventory: z.boolean().optional(),
  status: z.preprocess(value => {
    if (value === undefined || value === null || value === '') return 'ACTIVE';
    const normalized = String(value).trim().toUpperCase();
    return normalized === 'ACTIVE' ? 'ACTIVE' : normalized === 'INACTIVE' ? 'INACTIVE' : value;
  }, z.enum(['ACTIVE', 'INACTIVE'])),
  attributes: z.object({
    barcode: z.string().trim().max(100).optional(),
    tax: z.string().trim().max(60).optional(),
    priceType: z.string().trim().max(40).optional(),
    localCode: z.string().trim().max(100).optional(),
    internationalCode: z.string().trim().max(100).optional()
  }).default({})
}).strict();

export function parseErpItemMasterInput(body, kind) {
  const attributes = body?.attributes && typeof body.attributes === 'object' && !Array.isArray(body.attributes)
    ? body.attributes
    : {};
  const candidate = {
    code: body?.code,
    name: body?.name ?? body?.fullName,
    description: body?.description ?? '',
    categoryName: body?.categoryName ?? body?.category ?? body?.category_name ?? '',
    unitName: body?.unitName ?? body?.uom ?? body?.unit ?? '',
    sellingPrice: body?.sellingPrice ?? body?.selling_price,
    purchasePrice: body?.purchasePrice ?? body?.purchase_price ?? body?.cost,
    trackInventory: body?.trackInventory,
    status: body?.status ?? body?.state,
    attributes: Object.fromEntries(allowedAttributes
      .filter(key => body?.[key] !== undefined || attributes[key] !== undefined)
      .map(key => [key, body?.[key] ?? attributes[key]]))
  };
  const parsed = masterSchema.safeParse(candidate);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message || 'Invalid item data.' };
  if (kind === 'SERVICE' && parsed.data.trackInventory === true) {
    return { success: false, error: 'Services cannot track physical inventory.' };
  }
  return {
    success: true,
    data: {
      ...parsed.data,
      code: parsed.data.code.toUpperCase(),
      categoryName: parsed.data.categoryName || null,
      unitName: parsed.data.unitName || null,
      trackInventory: kind === 'SERVICE' ? false : parsed.data.trackInventory ?? true,
      attributes: Object.fromEntries(Object.entries(parsed.data.attributes).filter(([, value]) => value !== undefined))
    }
  };
}

export function serializeErpItemMaster(row) {
  const storedData = row.data && typeof row.data === 'object' && !Array.isArray(row.data) ? row.data : {};
  const storedAttributes = storedData.attributes && typeof storedData.attributes === 'object' && !Array.isArray(storedData.attributes)
    ? storedData.attributes
    : storedData;
  const legacyString = (...values) => {
    const value = values.find(candidate => candidate !== undefined && candidate !== null);
    return value === undefined ? '' : String(value);
  };
  const attributes = Object.fromEntries(allowedAttributes
    .filter(key => storedAttributes[key] !== undefined && storedAttributes[key] !== null)
    .map(key => [key, storedAttributes[key]]));
  return {
    ...attributes,
    id: row.id,
    code: row.code || '',
    name: row.name,
    description: legacyString(row.description, storedData.description),
    category: legacyString(row.category_name, storedData.categoryName, storedData.category),
    categoryName: legacyString(row.category_name, storedData.categoryName, storedData.category),
    uom: legacyString(row.unit_name, storedData.unitName, storedData.uom, storedData.unit),
    unitName: legacyString(row.unit_name, storedData.unitName, storedData.uom, storedData.unit),
    sellingPrice: legacyString(row.selling_price, storedData.sellingPrice),
    cost: legacyString(row.purchase_price, storedData.purchasePrice, storedData.cost),
    purchasePrice: legacyString(row.purchase_price, storedData.purchasePrice, storedData.cost),
    trackInventory: row.kind === 'SERVICE' ? false : row.track_inventory,
    state: row.status === 'INACTIVE' ? 'Inactive' : 'Active',
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

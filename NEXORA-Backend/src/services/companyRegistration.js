export const COMPANY_BUSINESS_TYPES = Object.freeze([
  'Retail Business',
  'Wholesale Business',
  'Manufacturing',
  'Electronics and Technology',
  'Supermarket and Grocery',
  'Hotel and Hospitality',
  'Restaurant and Cafe',
  'Pharmacy and Healthcare',
  'Construction and Building Materials',
  'Agriculture and Farming',
  'Transport and Logistics',
  'Education and Training',
  'Professional Services',
  'Import and Export',
  'Other'
]);

export function normalizeTin(tinNumber) {
  const normalized = String(tinNumber || '').trim().replace(/[^\d]/g, '');
  return normalized;
}

export function validateTin(tinNumber) {
  const normalized = normalizeTin(tinNumber);
  if (!normalized) return { valid: false, normalized, error: 'Official TIN number is required.' };
  if (!/^\d{10}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Official Ethiopian TIN number must contain exactly 10 digits.'
    };
  }
  return { valid: true, normalized };
}

export function normalizeBusinessType(value) {
  const normalized = String(value || '').trim();
  return COMPANY_BUSINESS_TYPES.find(option =>
    option.toLocaleLowerCase('en') === normalized.toLocaleLowerCase('en')
  ) || null;
}

export async function generateCompanyCode(executor) {
  const result = await executor.query(
    "SELECT 'NXR-' || EXTRACT(YEAR FROM CURRENT_DATE)::int || '-' || LPAD(nextval('public.nexora_company_code_seq')::text,6,'0') AS company_code"
  );
  const companyCode = result.rows[0]?.company_code;
  if (!companyCode || !/^NXR-\d{4}-\d{6}$/.test(companyCode)) {
    throw new Error('Company code could not be generated safely.');
  }
  return companyCode;
}

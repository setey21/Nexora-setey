export const EMPLOYEE_PARTY_STATUSES = Object.freeze(['ACTIVE', 'INACTIVE']);

const legacyPasswordKeys = [
  'password',
  'passwordHash',
  'password_hash',
  'accountPassword',
  'initialPassword',
  'confirmPassword'
];

export function normalizePartyStatus(value, fallback = 'ACTIVE') {
  const normalized = String(value ?? fallback).trim().toUpperCase();
  if (normalized === 'ACTIVE' || normalized === 'A') return 'ACTIVE';
  if (normalized === 'INACTIVE' || normalized === 'IN' || normalized === 'I') return 'INACTIVE';
  throw new Error(`Invalid party status "${String(value)}". Allowed values are ACTIVE and INACTIVE.`);
}

export function sanitizePartyData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const sanitized = { ...data };
  for (const key of legacyPasswordKeys) delete sanitized[key];
  delete sanitized.password_hash;
  return sanitized;
}

export function synchronizePartyDataStatus(data, status) {
  const normalizedStatus = normalizePartyStatus(status);
  const sanitized = sanitizePartyData(data);
  sanitized.status = normalizedStatus;
  return sanitized;
}

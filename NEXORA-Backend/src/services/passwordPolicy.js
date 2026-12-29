import { query } from '../config/db.js';

export function isStrongPassword(password) {
  return typeof password === 'string' && password.length >= 12 &&
    /[A-Z]/.test(password) && /[a-z]/.test(password) &&
    /\d/.test(password) && /[^A-Za-z0-9]/.test(password);
}

export function validatePasswordAgainstPolicy(password, policy) {
  if (typeof password !== 'string') return 'Password is required.';
  const minimumLength = Number(policy?.minimum_password_length ?? 12);
  if (password.length < minimumLength) return `Password must be at least ${minimumLength} characters.`;
  if (policy?.require_uppercase && !/[A-Z]/.test(password)) return 'Password must include an uppercase letter.';
  if (policy?.require_lowercase && !/[a-z]/.test(password)) return 'Password must include a lowercase letter.';
  if (policy?.require_number && !/\d/.test(password)) return 'Password must include a number.';
  if (policy?.require_special_character && !/[^A-Za-z0-9]/.test(password)) return 'Password must include a symbol.';
  return null;
}

export async function validateCompanyPassword(companyId, password) {
  const result = await query(`
    SELECT minimum_password_length,require_uppercase,require_lowercase,
           require_number,require_special_character
    FROM public.company_security_policies
    WHERE company_id=$1
    LIMIT 1
  `, [companyId]);
  const policy = result.rows[0] || {
    minimum_password_length: 12,
    require_uppercase: true,
    require_lowercase: true,
    require_number: true,
    require_special_character: true
  };
  return validatePasswordAgainstPolicy(password, policy);
}

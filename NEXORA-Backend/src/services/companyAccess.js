import { query } from '../config/db.js';

export function companyAccessFailure(company, now = Date.now()) {
  const status = String(company.status || '').toUpperCase();
  if (status === 'SUSPENDED') {
    return { error: 'Company access is suspended by the platform.', code: 'COMPANY_ACCESS_BLOCKED' };
  }
  if (status === 'PENDING_REVIEW') {
    return { error: 'Company is pending platform approval.', code: 'COMPANY_ACCESS_BLOCKED' };
  }
  if (status !== 'ACTIVE') {
    return { error: 'Company is inactive.', code: 'COMPANY_ACCESS_BLOCKED' };
  }

  const subscriptionStatus = String(company.subscription_status || '').toUpperCase();
  if (!['ACTIVE', 'TRIAL'].includes(subscriptionStatus)) {
    return { error: `Company subscription is ${subscriptionStatus.toLowerCase() || 'unavailable'}.`, code: 'COMPANY_ACCESS_BLOCKED' };
  }

  if (company.subscription_start_date && new Date(company.subscription_start_date).getTime() > now) {
    return { error: 'Company subscription has not started yet.', code: 'COMPANY_ACCESS_BLOCKED' };
  }
  if (company.subscription_expiry_date && new Date(company.subscription_expiry_date).getTime() <= now) {
    return { error: 'Company subscription has expired.', code: 'COMPANY_ACCESS_BLOCKED' };
  }

  return null;
}

export async function touchCompanySession(sessionId) {
  await query(`
    UPDATE public.user_sessions
    SET last_activity_at=NOW()
    WHERE id=$1 AND revoked_at IS NULL
      AND (last_activity_at IS NULL OR last_activity_at < NOW()-INTERVAL '5 minutes')
  `, [sessionId]);
}

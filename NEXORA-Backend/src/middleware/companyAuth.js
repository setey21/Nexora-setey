import crypto from 'node:crypto';
import { query } from '../config/db.js';
import { companyAccessFailure, touchCompanySession } from '../services/companyAccess.js';

const companyCookie = () => process.env.COMPANY_SESSION_COOKIE || 'nexora_company_sid';
const tokenHash = token => crypto.createHash('sha256').update(token).digest('hex');

export async function requireCompanyAuth(req, res, next) {
  const raw = req.cookies?.[companyCookie()];
  if (!raw) return res.status(401).json({ error: 'Company authentication required.' });

  const result = await query(`
    SELECT s.id session_id, s.company_id, s.membership_id, s.expires_at,
           m.user_id, m.status membership_status,
           u.username, u.email, u.full_name, u.status account_status,
           c.company_code, c.company_name, c.status company_status,
           c.subscription_status, c.subscription_start_date, c.subscription_expiry_date,
           c.metadata
    FROM public.user_sessions s
    JOIN public.company_memberships m ON m.id = s.membership_id AND m.company_id = s.company_id
    JOIN public.users u ON u.id = m.user_id
    JOIN public.companies c ON c.id = s.company_id
    WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()
  `, [tokenHash(raw)]);

  if (!result.rowCount) return res.status(401).json({ error: 'Session is invalid or expired.' });

  const row = result.rows[0];
  const accessFailure = companyAccessFailure({
    status: row.company_status,
    subscription_status: row.subscription_status,
    subscription_start_date: row.subscription_start_date,
    subscription_expiry_date: row.subscription_expiry_date
  });
  if (accessFailure) return res.status(403).json(accessFailure);

  if (row.account_status !== 'ACTIVE') {
    await query(`UPDATE public.user_sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL`, [row.session_id]);
    return res.status(401).json({ error: 'Account is inactive.' });
  }
  if (row.membership_status !== 'ACTIVE') {
    await query(`UPDATE public.user_sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL`, [row.session_id]);
    return res.status(403).json({ error: 'Company membership is inactive.', code: 'COMPANY_MEMBERSHIP_INACTIVE' });
  }

  await touchCompanySession(row.session_id);
  req.companyAuth = row;
  next();
}

export async function logCompanyAudit(clientOrQuery, {
  companyId,
  membershipId = null,
  actionKey,
  moduleKey,
  entityType = null,
  entityId = null,
  description = null,
  oldValues = null,
  newValues = null,
  req = null
}) {
  const exec = typeof clientOrQuery === 'function' ? clientOrQuery : clientOrQuery.query.bind(clientOrQuery);
  await exec(`
    INSERT INTO public.company_audit_logs (
      company_id, membership_id, action_key, module_key, entity_type, entity_id,
      description, old_values, new_values, ip_address, user_agent
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11)
  `, [
    companyId,
    membershipId,
    actionKey,
    moduleKey,
    entityType,
    entityId,
    description,
    oldValues ? JSON.stringify(oldValues) : null,
    newValues ? JSON.stringify(newValues) : null,
    req?.ip || null,
    req?.get?.('user-agent') || null
  ]);
}

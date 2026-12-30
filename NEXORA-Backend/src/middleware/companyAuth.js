import crypto from 'node:crypto';
import { pool } from '../config/db.js';
import { companyAccessFailure } from '../services/companyAccess.js';

const companyCookie = () => process.env.COMPANY_SESSION_COOKIE || 'nexora_company_sid';
const tokenHash = token => crypto.createHash('sha256').update(token).digest('hex');

export async function requireCompanyAuth(req, res, next) {
  const raw = req.cookies?.[companyCookie()];
  if (!raw) return res.status(401).json({ error: 'Company authentication required.' });

  const client = await pool.connect();
  try {
    await client.query(
      "SELECT set_config('app.session_token_hash', $1::text, false)",
      [tokenHash(raw)]
    );
    const sessionResult = await client.query(`
      SELECT id session_id, company_id, membership_id, expires_at
      FROM public.user_sessions
      WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at > NOW()
    `, [tokenHash(raw)]);
    if (!sessionResult.rowCount) {
      client.release();
      return res.status(401).json({ error: 'Session is invalid or expired.' });
    }
    const session = sessionResult.rows[0];
    await client.query(
      "SELECT set_config('app.current_company_id', $1::text, false)",
      [session.company_id]
    );
    const result = await client.query(`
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
      WHERE s.id=$1 AND s.token_hash=$2 AND s.revoked_at IS NULL AND s.expires_at > NOW()
    `, [session.session_id, tokenHash(raw)]);
    if (!result.rowCount) {
      client.release();
      return res.status(401).json({ error: 'Session is invalid or expired.' });
    }
    return await authenticateCompanyRow(req, res, client, result.rows[0], next);
  } catch (error) {
    client.release(error);
    throw error;
  }
}

async function authenticateCompanyRow(req, res, client, row, next) {
  const accessFailure = companyAccessFailure({
    status: row.company_status,
    subscription_status: row.subscription_status,
    subscription_start_date: row.subscription_start_date,
    subscription_expiry_date: row.subscription_expiry_date
  });
  if (accessFailure) {
    client.release();
    return res.status(403).json(accessFailure);
  }

  if (row.account_status !== 'ACTIVE') {
    try {
      await client.query(`UPDATE public.user_sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL`, [row.session_id]);
      return res.status(401).json({ error: 'Account is inactive.' });
    } catch (error) {
      throw error;
    } finally {
      client.release();
    }
  }
  if (row.membership_status !== 'ACTIVE') {
    try {
      await client.query(`UPDATE public.user_sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL`, [row.session_id]);
      return res.status(403).json({ error: 'Company membership is inactive.', code: 'COMPANY_MEMBERSHIP_INACTIVE' });
    } catch (error) {
      throw error;
    } finally {
      client.release();
    }
  }

  try {
    await client.query(
      "SELECT set_config('app.current_company_id', $1::text, false)",
      [row.company_id]
    );
    await client.query(`
      UPDATE public.user_sessions
      SET last_activity_at=NOW()
      WHERE id=$1 AND revoked_at IS NULL
        AND (last_activity_at IS NULL OR last_activity_at < NOW()-INTERVAL '5 minutes')
    `, [row.session_id]);
  } catch (error) {
    client.release(error);
    throw error;
  }
  client.release();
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

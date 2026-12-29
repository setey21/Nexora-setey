import crypto from 'node:crypto';
import { query } from '../config/db.js';

export const cookieName = () => process.env.SUPER_ADMIN_COOKIE || 'nexora_super_admin_sid';
export const hashToken = token => crypto.createHash('sha256').update(token).digest('hex');

export async function requireSuperAdmin(req, res, next) {
  const raw = req.cookies[cookieName()];
  if (!raw) return res.status(401).json({ error: 'Super Admin authentication required.' });
  const result = await query(`
    SELECT s.id session_id, a.id, a.full_name, a.username, a.email, a.status, a.is_active
    FROM nexora_super_admin.super_admin_sessions s
    JOIN nexora_super_admin.super_admins a ON a.id = s.super_admin_id
    WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()
  `, [hashToken(raw)]);
  if (!result.rowCount) return res.status(401).json({ error: 'Session is invalid or expired.' });
  const row = result.rows[0];
  if (row.status !== 'ACTIVE' || !row.is_active) return res.status(401).json({ error: 'Account is inactive.' });
  req.superAdmin = row;
  next();
}

export async function hasSuperAdminPermission(superAdminId, code) {
  const result = await query(`
    SELECT 1
    FROM nexora_super_admin.super_admin_role_assignments ra
    JOIN nexora_super_admin.super_admin_roles r ON r.id = ra.role_id
    JOIN nexora_super_admin.super_admin_role_permissions rp ON rp.role_id = r.id
    JOIN nexora_super_admin.super_admin_permissions p ON p.id = rp.permission_id
    WHERE ra.super_admin_id = $1 AND p.permission_code = $2
      AND r.is_active = TRUE
      AND (ra.expires_at IS NULL OR ra.expires_at > NOW())
    LIMIT 1
  `, [superAdminId, code]);
  return Boolean(result.rowCount);
}

export function requirePermission(code) {
  return async (req, res, next) => {
    if (!await hasSuperAdminPermission(req.superAdmin.id, code)) {
      return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
    }
    next();
  };
}

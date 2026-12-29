import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const pool = new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));

try {
  const permissions = await pool.query(`
    SELECT permission_code
    FROM nexora_super_admin.super_admin_permissions
    WHERE permission_code LIKE 'verification_code%'
    ORDER BY permission_code
  `);
  const rolePermissions = await pool.query(`
    SELECT r.role_code,p.permission_code
    FROM nexora_super_admin.super_admin_roles r
    JOIN nexora_super_admin.super_admin_role_permissions rp ON rp.role_id=r.id
    JOIN nexora_super_admin.super_admin_permissions p ON p.id=rp.permission_id
    WHERE r.role_code IN ('PLATFORM_OWNER','PLATFORM_ADMIN','SUPPORT_ADMIN')
    ORDER BY r.role_code,p.permission_code
  `);
  const constraints = await pool.query(`
    SELECT conname,pg_get_constraintdef(c.oid) definition
    FROM pg_constraint c
    JOIN pg_class t ON t.oid=c.conrelid
    JOIN pg_namespace n ON n.oid=t.relnamespace
    WHERE n.nspname='public' AND t.relname='companies'
    ORDER BY conname
  `);
  console.log(JSON.stringify({
    existingVerificationPermissions:permissions.rows,
    rolePermissions:rolePermissions.rows,
    companiesConstraints:constraints.rows
  },null,2));
} finally {
  await pool.end();
}

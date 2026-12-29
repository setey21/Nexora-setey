import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
import { requireExplicitDatabaseTarget } from './databaseTargetGuard.mjs';
import { runRegisteredMigration } from './runRegisteredMigration.mjs';

requireExplicitDatabaseTarget();
if (!runRegisteredMigration('013', import.meta.url)) process.exit(process.exitCode || 1);

const pool = new pg.Pool({
  ...createPostgresConnectionConfig(process.env.DATABASE_URL),
  options: '-c search_path=nexora_super_admin,public'
});

try {
  const result = await pool.query(`
    SELECT r.role_code, p.permission_code
    FROM nexora_super_admin.super_admin_roles r
    LEFT JOIN nexora_super_admin.super_admin_role_permissions rp ON rp.role_id = r.id
    LEFT JOIN nexora_super_admin.super_admin_permissions p ON p.id = rp.permission_id
    WHERE r.role_code IN ('PLATFORM_OWNER','PLATFORM_ADMIN','SUPPORT_ADMIN')
    ORDER BY r.role_code, p.permission_code
  `);
  console.log(JSON.stringify(result.rows, null, 2));
} finally {
  await pool.end();
}

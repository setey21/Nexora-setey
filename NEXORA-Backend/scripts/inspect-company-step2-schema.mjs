import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const pool = new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));

try {
  const tables = await pool.query(`
    SELECT table_schema,table_name
    FROM information_schema.tables
    WHERE table_schema='public'
    ORDER BY table_name
  `);
  const stepTables = await pool.query(`
    SELECT table_name,column_name,data_type,is_nullable,column_default
    FROM information_schema.columns
    WHERE table_schema='public'
      AND table_name IN (
        'users','company_memberships','branches','departments','roles','permissions',
        'role_permissions','membership_roles','user_sessions','company_audit_logs',
        'company_general_settings','company_preferences','company_notification_settings',
        'company_security_policies','company_module_settings','company_backup_jobs'
      )
    ORDER BY table_name,ordinal_position
  `);
  console.log(JSON.stringify({tables:tables.rows,stepTables:stepTables.rows},null,2));
} finally {
  await pool.end();
}

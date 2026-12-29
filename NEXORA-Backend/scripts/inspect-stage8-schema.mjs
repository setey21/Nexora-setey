import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const pool = new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));

try {
  const result = await pool.query(`
    SELECT table_name,column_name,data_type,is_nullable,column_default
    FROM information_schema.columns
    WHERE table_schema='nexora_super_admin'
      AND table_name IN ('super_admin_sessions','super_admin_audit_logs','super_admin_password_reset_challenges','super_admins')
    ORDER BY table_name,ordinal_position
  `);
  console.log(JSON.stringify(result.rows,null,2));
} finally {
  await pool.end();
}

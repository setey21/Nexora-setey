import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const pool = new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));

try {
  const result = await pool.query(`
    SELECT column_name,data_type,is_nullable,column_default
    FROM information_schema.columns
    WHERE table_schema='nexora_super_admin'
      AND table_name='super_admin_audit_logs'
    ORDER BY ordinal_position
  `);
  console.log(JSON.stringify(result.rows, null, 2));
} finally {
  await pool.end();
}

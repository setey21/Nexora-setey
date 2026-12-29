import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const pool = new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));

try {
  const columns = await pool.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='companies'
      AND column_name LIKE 'verification_code%'
    ORDER BY column_name
  `);
  const hashed = await pool.query(`
    SELECT COUNT(*)::int count FROM public.companies WHERE verification_code_hash IS NOT NULL
  `);
  const permissions = await pool.query(`
    SELECT permission_code FROM nexora_super_admin.super_admin_permissions
    WHERE permission_code LIKE 'verification_code%'
    ORDER BY permission_code
  `);
  console.log(JSON.stringify({
    columns:columns.rows.map(row=>row.column_name),
    hashedCompanies:hashed.rows[0].count,
    permissions:permissions.rows.map(row=>row.permission_code)
  },null,2));
} finally {
  await pool.end();
}

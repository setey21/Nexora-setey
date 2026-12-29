import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const pool = new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));

try {
  const result = await pool.query(`
    SELECT id,full_name,username,email,status,is_active
    FROM nexora_super_admin.super_admins
    ORDER BY created_at
  `);
  console.log(JSON.stringify(result.rows, null, 2));
} finally {
  await pool.end();
}

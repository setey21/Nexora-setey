import 'dotenv/config';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const [fullName, username, email, password] = process.argv.slice(2);
if (!fullName || !username || !email || !password) {
  console.error('Usage: npm run provision -- "<full name>" "<username>" "<email>" "<password>"');
  process.exit(1);
}
if (password.length < 12) {
  console.error('Password must be at least 12 characters.');
  process.exit(1);
}

const pool = new pg.Pool({
  ...createPostgresConnectionConfig(process.env.DATABASE_URL)
});
const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query("SET search_path TO nexora_super_admin, public");
  const existing = await client.query('SELECT 1 FROM nexora_super_admin.super_admins LIMIT 1');
  if (existing.rowCount) throw new Error('A Super Admin already exists.');
  const hash = await bcrypt.hash(password, 12);
  const admin = await client.query(`
    INSERT INTO nexora_super_admin.super_admins
      (full_name,username,email,password_hash,status,is_active,must_change_password,password_changed_at)
    VALUES ($1,$2,$3,$4,'ACTIVE',TRUE,FALSE,NOW()) RETURNING id
  `, [fullName,username,email.toLowerCase(),hash]);
  await client.query(`
    INSERT INTO nexora_super_admin.super_admin_role_assignments (super_admin_id,role_id)
    SELECT $1,id FROM nexora_super_admin.super_admin_roles WHERE role_code='PLATFORM_OWNER'
  `, [admin.rows[0].id]);
  await client.query('COMMIT');
  console.log(`Provisioned initial PLATFORM_OWNER ${username}.`);
} catch (error) {
  await client.query('ROLLBACK');
  console.error(error.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}

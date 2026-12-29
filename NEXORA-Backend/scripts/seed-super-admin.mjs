import 'dotenv/config';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
import { requireExplicitDatabaseTarget } from './databaseTargetGuard.mjs';

requireExplicitDatabaseTarget();

const fullName = process.env.SEED_SUPER_ADMIN_FULL_NAME;
const username = process.env.SEED_SUPER_ADMIN_USERNAME;
const email = process.env.SEED_SUPER_ADMIN_EMAIL;
const password = process.env.SEED_SUPER_ADMIN_PASSWORD;

if (!fullName || !username || !email || !password) {
  console.error('Set SEED_SUPER_ADMIN_FULL_NAME, SEED_SUPER_ADMIN_USERNAME, SEED_SUPER_ADMIN_EMAIL, and SEED_SUPER_ADMIN_PASSWORD.');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required.');
  process.exit(1);
}
if (password.length < 12) {
  console.error('SEED_SUPER_ADMIN_PASSWORD must be at least 12 characters.');
  process.exit(1);
}

const pool = new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));
const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query('SET search_path TO nexora_super_admin, public');
  const existing = await client.query(
    'SELECT id FROM nexora_super_admin.super_admins WHERE LOWER(username)=LOWER($1) OR LOWER(email)=LOWER($2) LIMIT 1',
    [username, email.toLowerCase()]
  );
  if (existing.rowCount) {
    const hash = await bcrypt.hash(password, 12);
    await client.query(`
      UPDATE nexora_super_admin.super_admins
      SET full_name=$2,email=$3,password_hash=$4,status='ACTIVE',is_active=TRUE,
          must_change_password=FALSE,password_changed_at=NOW(),
          failed_login_attempts=0,locked_until=NULL
      WHERE id=$1
    `, [existing.rows[0].id, fullName, email.toLowerCase(), hash]);
    await client.query(`
      INSERT INTO nexora_super_admin.super_admin_role_assignments (super_admin_id,role_id)
      SELECT $1,id FROM nexora_super_admin.super_admin_roles WHERE role_code='PLATFORM_OWNER'
      ON CONFLICT DO NOTHING
    `, [existing.rows[0].id]);
    console.log('Super Admin seed account updated.');
  } else {
    const hash = await bcrypt.hash(password, 12);
    const admin = await client.query(`
      INSERT INTO nexora_super_admin.super_admins
        (full_name,username,email,password_hash,status,is_active,must_change_password,password_changed_at)
      VALUES ($1,$2,$3,$4,'ACTIVE',TRUE,FALSE,NOW()) RETURNING id
    `, [fullName, username, email.toLowerCase(), hash]);
    await client.query(`
      INSERT INTO nexora_super_admin.super_admin_role_assignments (super_admin_id,role_id)
      SELECT $1,id FROM nexora_super_admin.super_admin_roles WHERE role_code='PLATFORM_OWNER'
    `, [admin.rows[0].id]);
  }
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  console.error(error.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}

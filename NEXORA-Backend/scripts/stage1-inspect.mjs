import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const pool = new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));

try {
  const columns = await pool.query(`
    SELECT table_name,column_name,data_type,is_nullable,column_default
    FROM information_schema.columns
    WHERE table_schema='nexora_super_admin'
    ORDER BY table_name,ordinal_position
  `);
  const constraints = await pool.query(`
    SELECT tc.table_name,tc.constraint_name,tc.constraint_type
    FROM information_schema.table_constraints tc
    WHERE tc.table_schema='nexora_super_admin'
    ORDER BY tc.table_name,tc.constraint_type,tc.constraint_name
  `);
  const counts = await Promise.all([
    pool.query('SELECT COUNT(*)::int count FROM nexora_super_admin.super_admins'),
    pool.query('SELECT COUNT(*)::int count FROM nexora_super_admin.super_admin_roles'),
    pool.query('SELECT COUNT(*)::int count FROM nexora_super_admin.super_admin_permissions'),
    pool.query('SELECT COUNT(*)::int count FROM nexora_super_admin.super_admin_role_assignments')
  ]);
  const roles = await pool.query('SELECT role_code,role_name,is_active FROM nexora_super_admin.super_admin_roles ORDER BY role_code');
  const permissions = await pool.query('SELECT permission_code,permission_name,module FROM nexora_super_admin.super_admin_permissions ORDER BY permission_code');
  console.log(JSON.stringify({
    counts: { admins: counts[0].rows[0].count, roles: counts[1].rows[0].count, permissions: counts[2].rows[0].count, assignments: counts[3].rows[0].count },
    roles: roles.rows,
    permissions: permissions.rows,
    constraints: constraints.rows
  }, null, 2));
  console.log('COLUMNS');
  console.log(JSON.stringify(columns.rows,null,2));
} finally {
  await pool.end();
}

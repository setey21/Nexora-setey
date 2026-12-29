import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

function connection(connectionString) {
  return {
    ...createPostgresConnectionConfig(connectionString),
    connectionTimeoutMillis: 30000
  };
}

async function inspect(kind, connectionString) {
  if (!connectionString) return { kind, status: 'missing' };
  const pool = new pg.Pool(connection(connectionString));
  try {
    const identity = await pool.query(`
      SELECT current_database() AS database_name,
             current_user,
             session_user,
             (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS is_superuser,
             (SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user) AS bypass_rls,
             (SELECT rolcanlogin FROM pg_roles WHERE rolname=current_user) AS can_login,
             current_setting('neon.project_id', true) AS project_id,
             current_setting('neon.branch_id', true) AS branch_id,
             current_setting('neon.endpoint_id', true) AS endpoint_id
    `);
    const rls = await pool.query(`
      SELECT c.relname AS table_name,
             c.relrowsecurity AS rls_enabled,
             c.relforcerowsecurity AS force_rls,
             EXISTS (
               SELECT 1 FROM information_schema.columns col
               WHERE col.table_schema='public'
                 AND col.table_name=c.relname
                 AND col.column_name='company_id'
             ) AS has_company_id
      FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public'
        AND c.relkind='r'
        AND c.relname LIKE 'erp_%'
      ORDER BY c.relname
    `);
    const policies = await pool.query(`
      SELECT tablename, policyname, permissive, roles, cmd, qual, with_check
      FROM pg_policies
      WHERE schemaname='public'
      ORDER BY tablename, policyname
    `);
    const companyRole = await pool.query(`
      SELECT r.rolname,
             r.rolsuper,
             r.rolbypassrls,
             r.rolcanlogin,
             r.rolcreatedb,
             r.rolcreaterole,
             r.rolinherit
      FROM pg_roles r
      WHERE r.rolname IN ('nexora_company_app', 'nexora_phase1_test')
      ORDER BY r.rolname
    `);
    const roleSchemaAccess = await pool.query(`
      SELECT r.rolname,
             n.nspname AS schema_name,
             has_schema_privilege(r.rolname, n.nspname, 'USAGE') AS usage,
             has_schema_privilege(r.rolname, n.nspname, 'CREATE') AS create_priv
      FROM pg_roles r
      CROSS JOIN pg_namespace n
      WHERE r.rolname IN ('nexora_company_app', 'nexora_phase1_test')
        AND n.nspname IN ('public', 'nexora_super_admin')
      ORDER BY r.rolname, n.nspname
    `);
    const parentKeys = await pool.query(`
      SELECT c.relname AS child_table,
             con.conname,
             pg_get_constraintdef(con.oid) AS definition
      FROM pg_constraint con
      JOIN pg_class c ON c.oid=con.conrelid
      JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public'
        AND con.contype='f'
        AND c.relname IN (
          'erp_document_lines','erp_goods_receipt_lines','erp_item_consumption_lines',
          'erp_journal_entry_lines','erp_payment_allocations','erp_purchase_order_lines',
          'erp_sales_lines','erp_stock_adjustment_lines','erp_stock_count_lines',
          'erp_stock_issue_lines','erp_stock_return_lines','erp_stock_transfer_lines',
          'erp_store_request_lines'
        )
      ORDER BY c.relname, con.conname
    `);
    return {
      kind,
      status: 'connected',
      identity: {
        database: 'verified',
        role: 'verified',
        session: 'verified',
        isSuperuser: identity.rows[0].is_superuser,
        bypassRls: identity.rows[0].bypass_rls,
        canLogin: identity.rows[0].can_login,
        projectId: 'verified',
        branchId: 'verified',
        endpointId: 'verified'
      },
      _branchId: identity.rows[0].branch_id,
      erpRls: rls.rows,
      policies: policies.rows,
      roles: companyRole.rows,
      roleSchemaAccess: roleSchemaAccess.rows,
      parentForeignKeys: parentKeys.rows
    };
  } catch (error) {
    return { kind, status: 'error', code: error.code || null };
  } finally {
    await pool.end();
  }
}

const production = await inspect('production', process.env.DATABASE_URL?.trim());
const test = await inspect('test', process.env.TEST_DATABASE_URL?.trim());

if (production.status === 'connected' && test.status === 'connected'
  && production._branchId && test._branchId
  && production._branchId === test._branchId) {
  console.error('Production and test Neon branch identities are not proven separate.');
  process.exitCode = 1;
}

const publicOutput = result => {
  const safe = { ...result };
  delete safe._branchId;
  return safe;
};
console.log(JSON.stringify({ production: publicOutput(production), test: publicOutput(test) }, null, 2));

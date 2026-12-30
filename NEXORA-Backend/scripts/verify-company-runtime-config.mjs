import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig, normalizeVerifiedSslUrl } from '../src/config/postgresConnection.js';

const companyUrl = process.env.COMPANY_DATABASE_URL?.trim();
if (!companyUrl) {
  console.log(JSON.stringify({
    status: 'BLOCKED',
    reason: 'COMPANY_DATABASE_URL is not configured.',
    fallback: 'DATABASE_URL would remain in use.'
  }));
  process.exit(1);
}

let parsedUrl;
try {
  parsedUrl = new URL(companyUrl);
} catch {
  console.log(JSON.stringify({ status: 'BLOCKED', reason: 'COMPANY_DATABASE_URL is invalid.' }));
  process.exit(1);
}

if (parsedUrl.protocol !== 'postgres:' && parsedUrl.protocol !== 'postgresql:') {
  console.log(JSON.stringify({ status: 'BLOCKED', reason: 'COMPANY_DATABASE_URL uses an invalid protocol.' }));
  process.exit(1);
}
if (parsedUrl.searchParams.get('sslmode') !== 'verify-full') {
  console.log(JSON.stringify({ status: 'BLOCKED', reason: 'COMPANY_DATABASE_URL must use sslmode=verify-full.' }));
  process.exit(1);
}

const productionUrl = process.env.DATABASE_URL?.trim();
if (productionUrl) {
  const production = new URL(productionUrl);
  if (production.hostname === parsedUrl.hostname
    && (production.port || '5432') === (parsedUrl.port || '5432')
    && production.pathname === parsedUrl.pathname
    && production.username !== parsedUrl.username) {
    console.log(JSON.stringify({
      status: 'BLOCKED',
      reason: 'Dedicated runtime endpoint must not be confused with the owner connection.'
    }));
    process.exit(1);
  }
}

const pool = new pg.Pool({
  ...createPostgresConnectionConfig(normalizeVerifiedSslUrl(companyUrl)),
  connectionTimeoutMillis: 15000,
  max: 1
});

try {
  const result = await pool.query(`
    SELECT current_database() AS database_name,
           current_user,
           (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS is_superuser,
           (SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user) AS bypass_rls,
           current_setting('neon.project_id', true) AS project_id,
           current_setting('neon.branch_id', true) AS branch_id,
           current_setting('neon.endpoint_id', true) AS endpoint_id
  `);
  const row = result.rows[0];
  const validRole = row.current_user === 'nexora_company_app';
  const validPrivileges = row.is_superuser === false && row.bypass_rls === false;
  const capabilityResult = validRole
    ? await pool.query(`
        SELECT
          has_schema_privilege(current_user, 'public', 'USAGE') AS public_schema_usage,
          has_table_privilege(current_user, 'public.erp_sales', 'SELECT,INSERT,UPDATE,DELETE') AS sales_access,
          has_table_privilege(current_user, 'public.erp_sales_lines', 'SELECT,INSERT,UPDATE,DELETE') AS sales_lines_access,
          has_table_privilege(current_user, 'public.erp_items', 'SELECT,INSERT,UPDATE,DELETE') AS items_access,
          has_table_privilege(current_user, 'public.erp_stores', 'SELECT,INSERT,UPDATE,DELETE') AS stores_access,
          has_table_privilege(current_user, 'public.erp_stock_balances', 'SELECT,INSERT,UPDATE,DELETE') AS stock_balances_access,
          has_table_privilege(current_user, 'public.erp_stock_movements', 'SELECT,INSERT,UPDATE,DELETE') AS stock_movements_access,
          has_table_privilege(current_user, 'public.erp_payments', 'SELECT,INSERT,UPDATE,DELETE') AS payments_access,
          has_table_privilege(current_user, 'public.erp_payment_allocations', 'SELECT,INSERT,UPDATE,DELETE') AS payment_allocations_access,
          has_table_privilege(current_user, 'public.erp_chart_of_accounts', 'SELECT,INSERT,UPDATE,DELETE') AS accounts_access,
          has_table_privilege(current_user, 'public.erp_journal_entries', 'SELECT,INSERT,UPDATE,DELETE') AS journals_access,
          has_table_privilege(current_user, 'public.erp_journal_entry_lines', 'SELECT,INSERT,UPDATE,DELETE') AS journal_lines_access
      `)
    : { rows: [{}] };
  const rlsResult = await pool.query(`
    SELECT c.relname AS table_name,
           c.relrowsecurity AS rls_enabled,
           COUNT(p.polname)::int AS policy_count
    FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace
    LEFT JOIN pg_policies p ON p.schemaname=n.nspname AND p.tablename=c.relname
    WHERE n.nspname='public'
      AND c.relname=ANY($1::text[])
    GROUP BY c.relname,c.relrowsecurity
    ORDER BY c.relname
  `, [['erp_sales','erp_sales_lines','erp_items','erp_stores','erp_stock_balances','erp_stock_movements','erp_payments','erp_payment_allocations','erp_chart_of_accounts','erp_journal_entries','erp_journal_entry_lines','erp_tax_rates','erp_document_sequences','user_sessions','companies']]);
  const capabilities = capabilityResult.rows[0];
  console.log(JSON.stringify({
    status: validRole && validPrivileges ? 'PASS' : 'BLOCKED',
    databaseName: row.database_name,
    role: row.current_user,
    isSuperuser: row.is_superuser,
    bypassRls: row.bypass_rls,
    capabilities,
    rls: rlsResult.rows,
    neonProjectVerified: Boolean(row.project_id),
    neonBranchVerified: Boolean(row.branch_id),
    neonEndpointVerified: Boolean(row.endpoint_id)
  }));
  if (!validRole || !validPrivileges) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({
    status: 'BLOCKED',
    reason: 'Runtime authentication or connection failed.',
    postgresCode: typeof error?.code === 'string' ? error.code : 'UNKNOWN'
  }));
  process.exitCode = 1;
} finally {
  await pool.end();
}

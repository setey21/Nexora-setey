import 'dotenv/config';
import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../../src/config/postgresConnection.js';
import { clearCompanyContextOnConnect } from '../../src/services/companyContext.js';

function poolFor(connectionString) {
  return new pg.Pool({
    ...createPostgresConnectionConfig(connectionString),
    connectionTimeoutMillis: 30000,
    verify: clearCompanyContextOnConnect
  });
}

test('test mode requires TEST_DATABASE_URL and never falls back to production', () => {
  assert.equal(process.env.NODE_ENV, 'test');
  assert.ok(process.env.TEST_DATABASE_URL?.trim());
  assert.notEqual(
    process.env.TEST_DATABASE_URL?.trim(),
    process.env.DATABASE_URL?.trim()
  );
});

test('test database role is not superuser and cannot bypass RLS', async () => {
  const pool = poolFor(process.env.TEST_DATABASE_URL);
  try {
    const result = await pool.query(`
      SELECT current_database() AS database_name,
             current_user,
             (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS is_superuser,
             (SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user) AS bypass_rls
    `);
    assert.equal(result.rows[0].is_superuser, false);
    assert.equal(result.rows[0].bypass_rls, false);
  } finally {
    await pool.end();
  }
});

test('forced RLS isolates company contexts and rejects missing context', async () => {
  const pool = poolFor(process.env.TEST_DATABASE_URL);
  const client = await pool.connect();
  const probeTable = `nexora_rls_probe_${crypto.randomUUID().replaceAll('-', '')}`;
  const probePolicy = `${probeTable}_tenant`;
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    await client.query(`CREATE TEMP TABLE ${probeTable} (company_id text, secret text) ON COMMIT DROP`);
    await client.query(`ALTER TABLE pg_temp.${probeTable} ENABLE ROW LEVEL SECURITY`);
    await client.query(`ALTER TABLE pg_temp.${probeTable} FORCE ROW LEVEL SECURITY`);
    await client.query(`
      CREATE POLICY ${probePolicy} ON pg_temp.${probeTable}
      USING (company_id = NULLIF(current_setting('app.current_company_id', true), ''))
      WITH CHECK (company_id = NULLIF(current_setting('app.current_company_id', true), ''))
    `);

    await client.query("SELECT set_config('app.current_company_id', 'company-a', true)");
    await client.query(`INSERT INTO pg_temp.${probeTable} VALUES ('company-a', 'a-secret')`);
    await client.query("SELECT set_config('app.current_company_id', 'company-b', true)");
    await client.query(`INSERT INTO pg_temp.${probeTable} VALUES ('company-b', 'b-secret')`);
    await client.query("SELECT set_config('app.current_company_id', 'company-a', true)");
    const companyA = await client.query(`SELECT * FROM pg_temp.${probeTable}`);
    assert.deepEqual(companyA.rows.map(row => row.secret), ['a-secret']);
    const crossCompanyAUpdate = await client.query(
      `UPDATE pg_temp.${probeTable} SET secret='unauthorized' WHERE company_id='company-b'`
    );
    assert.equal(crossCompanyAUpdate.rowCount, 0);
    const crossCompanyADelete = await client.query(
      `DELETE FROM pg_temp.${probeTable} WHERE company_id='company-b'`
    );
    assert.equal(crossCompanyADelete.rowCount, 0);
    await client.query('SAVEPOINT company_a_cross_company_insert');
    await assert.rejects(
      client.query(`INSERT INTO pg_temp.${probeTable} VALUES ('company-b', 'unauthorized')`),
      error => error.code === '42501'
    );
    await client.query('ROLLBACK TO SAVEPOINT company_a_cross_company_insert');

    await client.query("SELECT set_config('app.current_company_id', 'company-b', true)");
    const companyB = await client.query(`SELECT * FROM pg_temp.${probeTable}`);
    assert.deepEqual(companyB.rows.map(row => row.secret), ['b-secret']);
    const crossCompanyBUpdate = await client.query(
      `UPDATE pg_temp.${probeTable} SET secret='unauthorized' WHERE company_id='company-a'`
    );
    assert.equal(crossCompanyBUpdate.rowCount, 0);
    const crossCompanyBDelete = await client.query(
      `DELETE FROM pg_temp.${probeTable} WHERE company_id='company-a'`
    );
    assert.equal(crossCompanyBDelete.rowCount, 0);
    await client.query('SAVEPOINT company_b_cross_company_insert');
    await assert.rejects(
      client.query(`INSERT INTO pg_temp.${probeTable} VALUES ('company-a', 'unauthorized')`),
      error => error.code === '42501'
    );
    await client.query('ROLLBACK TO SAVEPOINT company_b_cross_company_insert');

    await client.query('SAVEPOINT missing_tenant_context');
    await client.query("SELECT set_config('app.current_company_id', '', true)");
    const missingContext = await client.query(`SELECT * FROM pg_temp.${probeTable}`);
    assert.equal(missingContext.rowCount, 0);
    await assert.rejects(
      client.query(`INSERT INTO pg_temp.${probeTable} VALUES ('company-a', 'missing-context')`),
      error => error.code === '42501'
    );
    await client.query('ROLLBACK TO SAVEPOINT missing_tenant_context');
    await client.query("SELECT set_config('app.current_company_id', '', true)");
    await client.query("SELECT set_config('app.current_company_id', 'company-c', true)");
    const unauthorizedContext = await client.query(
      `SELECT * FROM pg_temp.${probeTable}`
    );
    assert.equal(unauthorizedContext.rowCount, 0);
    await client.query('ROLLBACK');
    transactionOpen = false;

    const clearedContext = await client.query(`
      SELECT NULLIF(current_setting('app.current_company_id', true), '') IS NULL AS cleared
    `);
    assert.equal(clearedContext.rows[0].cleared, true);
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
});

test('existing branches RLS isolates two companies', async () => {
  const pool = poolFor(process.env.TEST_DATABASE_URL);
  const client = await pool.connect();
  const suffix = crypto.randomUUID();
  const companyA = crypto.randomUUID();
  const companyB = crypto.randomUUID();
  const branchA = crypto.randomUUID();
  const branchB = crypto.randomUUID();

  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO public.companies (id, company_code, company_name, business_type)
       VALUES ($1, $2, $3, 'TEST')`,
      [companyA, `P1A-${suffix}`, 'Phase 1 Test Company A']
    );
    await client.query(
      `INSERT INTO public.companies (id, company_code, company_name, business_type)
       VALUES ($1, $2, $3, 'TEST')`,
      [companyB, `P1B-${suffix}`, 'Phase 1 Test Company B']
    );

    await client.query("SELECT set_config('app.current_company_id', $1, true)", [companyA]);
    await client.query(
      `INSERT INTO public.branches
       (id, company_id, branch_code, branch_name, is_head_office, status)
       VALUES ($1, $2, $3, $4, true, 'ACTIVE')`,
      [branchA, companyA, `A-${suffix}`, 'Company A Branch']
    );

    await client.query("SELECT set_config('app.current_company_id', $1, true)", [companyB]);
    await client.query(
      `INSERT INTO public.branches
       (id, company_id, branch_code, branch_name, is_head_office, status)
       VALUES ($1, $2, $3, $4, true, 'ACTIVE')`,
      [branchB, companyB, `B-${suffix}`, 'Company B Branch']
    );

    await client.query("SELECT set_config('app.current_company_id', $1, true)", [companyA]);
    const companyAResult = await client.query(
      'SELECT id, company_id FROM public.branches WHERE id = ANY($1::uuid[])',
      [[branchA, branchB]]
    );
    assert.deepEqual(companyAResult.rows.map(row => row.id), [branchA]);

    const crossCompanyUpdate = await client.query(
      "UPDATE public.branches SET branch_name='unauthorized' WHERE id=$1",
      [branchB]
    );
    assert.equal(crossCompanyUpdate.rowCount, 0);

    const crossCompanyDelete = await client.query(
      'DELETE FROM public.branches WHERE id=$1',
      [branchB]
    );
    assert.equal(crossCompanyDelete.rowCount, 0);

    await client.query("SELECT set_config('app.current_company_id', '', true)");
    const missingContext = await client.query(
      'SELECT id FROM public.branches WHERE id = ANY($1::uuid[])',
      [[branchA, branchB]]
    );
    assert.equal(missingContext.rowCount, 0);

    await client.query("SELECT set_config('app.current_company_id', $1, true)", [crypto.randomUUID()]);
    const unauthorizedContext = await client.query(
      'SELECT id FROM public.branches WHERE id = ANY($1::uuid[])',
      [[branchA, branchB]]
    );
    assert.equal(unauthorizedContext.rowCount, 0);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    await pool.end();
  }
});

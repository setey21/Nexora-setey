import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../../src/config/postgresConnection.js';
import { clearCompanyContextOnConnect } from '../../src/services/companyContext.js';
import { createCompanyEmployeeInTransaction } from '../../src/services/employeeRegistration.js';
import {
  validateConfiguration,
  validateTestDatabaseIdentity,
  validateTestRuntimeRole
} from '../../scripts/verify-test-target-lib.mjs';

const config = validateConfiguration(process.env);
const pool = new pg.Pool({
  ...createPostgresConnectionConfig(config.testUrl),
  connectionTimeoutMillis: 15000,
  max: 2,
  verify: clearCompanyContextOnConnect
});
const adminPool = new pg.Pool({
  ...createPostgresConnectionConfig(config.testAdminUrl),
  connectionTimeoutMillis: 15000,
  max: 1,
  verify: clearCompanyContextOnConnect
});
let fixtureActorUserId;

function uuid() {
  return crypto.randomUUID();
}

function employeeData(fixture, { createLogin = true, overrides = {} } = {}) {
  const suffix = uuid().replaceAll('-', '');
  return {
    code: `IT-${suffix}`,
    fullName: `Integration Employee ${suffix}`,
    email: `employee-${suffix}@integration.test`,
    phone: '+10000000000',
    departmentId: fixture.departmentId,
    branchId: fixture.branchId,
    position: 'Integration test',
    status: 'ACTIVE',
    createLogin,
    ...(createLogin ? {
      username: `it_${suffix}`,
      password: 'IntegrationTest!Pass123',
      roleIds: [fixture.roleId]
    } : {}),
    ...overrides
  };
}

async function insertCompany(client, companyId, suffix) {
  await client.query(
    `INSERT INTO public.companies (id, company_code, company_name, business_type)
     VALUES ($1, $2, $3, 'TEST')`,
    [companyId, `EMPIT-${suffix}`, `Employee Integration ${suffix}`]
  );
}

async function createFixture(client) {
  const suffix = uuid().replaceAll('-', '');
  const fixture = {
    companyId: uuid(),
    branchId: uuid(),
    departmentId: uuid(),
    roleId: uuid(),
    suffix
  };

  await client.query("SELECT set_config('app.current_company_id', $1, true)", [fixture.companyId]);
  await insertCompany(client, fixture.companyId, suffix);
  await client.query(
    `INSERT INTO public.branches
       (id, company_id, branch_code, branch_name, is_head_office, status)
     VALUES ($1, $2, $3, $4, true, 'ACTIVE')`,
    [fixture.branchId, fixture.companyId, `EIB-${suffix}`, `Employee Branch ${suffix}`]
  );
  await client.query(
    `INSERT INTO public.departments
       (id, company_id, branch_id, department_code, department_name)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      fixture.departmentId,
      fixture.companyId,
      fixture.branchId,
      `EID-${suffix}`,
      `Employee Department ${suffix}`
    ]
  );
  await client.query(
    `INSERT INTO public.roles
       (id, company_id, role_code, role_name, description, is_system_role, is_editable, status)
     VALUES ($1, $2, $3, $4, $5, false, true, 'ACTIVE')`,
    [
      fixture.roleId,
      fixture.companyId,
      `EIR-${suffix}`,
      `Employee Role ${suffix}`,
      'Employee registration integration fixture'
    ]
  );
  const permission = await client.query(`
    SELECT id
    FROM public.permissions
    WHERE permission_key = 'users.create'
    LIMIT 1
  `);
  assert.equal(permission.rowCount, 1, 'The test branch must contain users.create permission metadata.');
  await client.query(`
    INSERT INTO public.role_permissions (company_id, role_id, permission_id)
    VALUES ($1, $2, $3)
  `, [fixture.companyId, fixture.roleId, permission.rows[0].id]);

  const actorMembership = await client.query(`
    INSERT INTO public.company_memberships (
      company_id, user_id, employee_code, job_title, department_id,
      branch_id, status, joined_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', NOW())
    RETURNING id
  `, [
    fixture.companyId,
    fixtureActorUserId,
    `ACTOR-${suffix}`,
    'Integration test actor',
    fixture.departmentId,
    fixture.branchId
  ]);
  fixture.actorMembershipId = actorMembership.rows[0].id;
  await client.query(`
    INSERT INTO public.membership_roles (
      company_id, membership_id, role_id, assigned_by_membership_id
    )
    VALUES ($1, $2, $3, $2)
  `, [fixture.companyId, fixture.actorMembershipId, fixture.roleId]);
  return fixture;
}

async function withFixture(run) {
  const client = await pool.connect();
  let transactionOpen = false;
  let operationError;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const fixture = await createFixture(client);
    return await run(client, fixture);
  } catch (error) {
    operationError = error;
    throw error;
  } finally {
    if (transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        client.release(rollbackError);
        if (operationError) {
          throw new AggregateError(
            [operationError, rollbackError],
            'Employee integration test failed and its fixture transaction could not be rolled back.'
          );
        }
        throw rollbackError;
      }
    }
    client.release();
  }
}

function createEmployee(client, fixture, data, req = { ip: '127.0.0.1', get: () => 'integration-test' }) {
  return createCompanyEmployeeInTransaction(client, {
    companyId: fixture.companyId,
    actorMembershipId: fixture.actorMembershipId,
    data,
    req
  });
}

before(async () => {
  assert.equal(process.env.NODE_ENV, 'test');
  const identityResult = await pool.query(`
    SELECT current_database() AS database_name,
           current_setting('neon.project_id', true) AS project_id,
           current_setting('neon.branch_id', true) AS branch_id,
           (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS is_superuser,
           (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypass_rls
  `);
  const identity = identityResult.rows[0];
  validateTestDatabaseIdentity(identity, config);
  validateTestRuntimeRole(identity);
  const adminIdentityResult = await adminPool.query(`
    SELECT current_database() AS database_name,
           current_user,
           current_setting('neon.project_id', true) AS project_id,
           current_setting('neon.branch_id', true) AS branch_id,
           (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS is_superuser
  `);
  const adminIdentity = adminIdentityResult.rows[0];
  validateTestDatabaseIdentity(adminIdentity, config);
  assert.equal(adminIdentity.is_superuser, false);
  assert.notEqual(adminIdentity.current_user, identity.current_user);

  const actor = await adminPool.query(`
    SELECT id
    FROM public.users
    WHERE status = 'ACTIVE'
    ORDER BY created_at
    LIMIT 1
  `);
  assert.equal(actor.rowCount, 1, 'A test-branch active account is required for isolated employee fixtures.');
  fixtureActorUserId = actor.rows[0].id;

  const constraintResult = await pool.query(`
    SELECT source_schema.nspname AS membership_schema,
           source_table.relname AS membership_table,
           employee_schema.nspname AS employee_schema,
           employee_table.relname AS employee_table,
           ARRAY(
             SELECT a.attname::text
             FROM unnest(c.conkey) WITH ORDINALITY AS key_column(attnum, position)
             JOIN pg_attribute a
               ON a.attrelid = c.conrelid AND a.attnum = key_column.attnum
             ORDER BY key_column.position
           ) AS membership_columns,
           ARRAY(
             SELECT a.attname::text
             FROM unnest(c.confkey) WITH ORDINALITY AS key_column(attnum, position)
             JOIN pg_attribute a
               ON a.attrelid = c.confrelid AND a.attnum = key_column.attnum
             ORDER BY key_column.position
           ) AS employee_columns,
           pg_get_constraintdef(c.oid) AS definition,
           c.confdeltype,
           c.convalidated,
           (SELECT NOT attnotnull FROM pg_attribute
            WHERE attrelid = c.conrelid AND attname = 'employee_id' AND NOT attisdropped) AS employee_id_nullable,
           (SELECT NOT attnotnull FROM pg_attribute
            WHERE attrelid = c.conrelid AND attname = 'company_id' AND NOT attisdropped) AS company_id_nullable
    FROM pg_constraint c
    JOIN pg_class source_table ON source_table.oid = c.conrelid
    JOIN pg_namespace source_schema ON source_schema.oid = source_table.relnamespace
    JOIN pg_class employee_table ON employee_table.oid = c.confrelid
    JOIN pg_namespace employee_schema ON employee_schema.oid = employee_table.relnamespace
    WHERE c.conrelid = 'public.company_memberships'::regclass
      AND c.conname = 'memberships_employee_company_fk'
      AND c.contype = 'f'
  `);
  assert.equal(constraintResult.rowCount, 1, 'Migration 019 must be applied before employee integration tests.');
  const constraint = constraintResult.rows[0];
  const observedConstraint = {
    referencing: {
      schema: constraint.membership_schema,
      table: constraint.membership_table,
      columns: constraint.membership_columns
    },
    referenced: {
      schema: constraint.employee_schema,
      table: constraint.employee_table,
      columns: constraint.employee_columns
    },
    deleteAction: constraint.definition.match(/ON DELETE .+$/i)?.[0] || null,
    deleteActionCode: constraint.confdeltype,
    validated: constraint.convalidated
  };
  assert.deepEqual(observedConstraint, {
    referencing: {
      schema: 'public',
      table: 'company_memberships',
      columns: ['company_id', 'employee_id']
    },
    referenced: {
      schema: 'public',
      table: 'erp_parties',
      columns: ['company_id', 'id']
    },
    deleteAction: 'ON DELETE SET NULL (employee_id)',
    deleteActionCode: 'n',
    validated: true
  }, `Live FK does not match the tenant-safe employee relationship: ${constraint.definition}`);
  assert.equal(constraint.employee_id_nullable, true);
  assert.equal(constraint.company_id_nullable, false);
  assert.equal(constraint.employee_id_nullable, true);
  assert.equal(constraint.company_id_nullable, false);
});

after(async () => {
  await Promise.all([pool.end(), adminPool.end()]);
});

test('real PostgreSQL employee login creation preserves company, department, branch, and role relationships', async () => {
  await withFixture(async (client, fixture) => {
    const { employee, account } = await createEmployee(
      client,
      fixture,
      employeeData(fixture)
    );

    assert.equal(employee.company_id, fixture.companyId);
    assert.equal(employee.party_type, 'EMPLOYEE');
    assert.ok(account.userId);

    const relationships = await client.query(`
      SELECT m.company_id, m.employee_id, m.department_id, m.branch_id,
             mr.role_id, u.id AS user_id
      FROM public.company_memberships m
      JOIN public.users u ON u.id = m.user_id
      JOIN public.membership_roles mr
        ON mr.company_id = m.company_id AND mr.membership_id = m.id
      WHERE m.id = $1
    `, [account.membershipId]);
    assert.equal(relationships.rowCount, 1);
    assert.deepEqual(relationships.rows[0], {
      company_id: fixture.companyId,
      employee_id: employee.id,
      department_id: fixture.departmentId,
      branch_id: fixture.branchId,
      role_id: fixture.roleId,
      user_id: account.userId
    });

    const otherCompanyId = uuid();
    const otherEmployeeId = uuid();
    const otherSuffix = uuid().replaceAll('-', '');
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [otherCompanyId]);
    await insertCompany(client, otherCompanyId, otherSuffix);
    await client.query(
      `INSERT INTO public.erp_parties (id, company_id, party_type, code, name)
       VALUES ($1, $2, 'EMPLOYEE', $3, $4)`,
      [otherEmployeeId, otherCompanyId, `OTHER-${otherSuffix}`, `Other Employee ${otherSuffix}`]
    );
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [fixture.companyId]);

    await client.query('SAVEPOINT cross_company_employee_fk');
    await assert.rejects(
      client.query(
        'UPDATE public.company_memberships SET employee_id = $1 WHERE id = $2',
        [otherEmployeeId, account.membershipId]
      ),
      error => error.code === '23503' && error.constraint === 'memberships_employee_company_fk'
    );
    await client.query('ROLLBACK TO SAVEPOINT cross_company_employee_fk');

    await client.query(
      'DELETE FROM public.erp_parties WHERE id = $1 AND company_id = $2',
      [employee.id, fixture.companyId]
    );
    const retainedMembership = await client.query(
      'SELECT company_id, employee_id FROM public.company_memberships WHERE id = $1',
      [account.membershipId]
    );
    assert.deepEqual(retainedMembership.rows[0], {
      company_id: fixture.companyId,
      employee_id: null
    });
  });
});

test('real PostgreSQL employee creation without login access creates no account or membership', async () => {
  await withFixture(async (client, fixture) => {
    const data = employeeData(fixture, { createLogin: false });
    const { employee, account } = await createEmployee(client, fixture, data);
    assert.equal(employee.company_id, fixture.companyId);
    assert.equal(account, null);

    const membership = await client.query(
      `SELECT id FROM public.company_memberships
       WHERE company_id = $1 AND (employee_id = $2 OR employee_code = $3)`,
      [fixture.companyId, employee.id, employee.code]
    );
    assert.equal(membership.rowCount, 0);
    const user = await client.query(
      'SELECT id FROM public.users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)',
      [data.username || '', data.email]
    );
    assert.equal(user.rowCount, 0);
  });
});

test('real PostgreSQL rejects an employee department from another company', async () => {
  await withFixture(async (client, fixture) => {
    const otherCompanyId = uuid();
    const otherBranchId = uuid();
    const otherDepartmentId = uuid();
    const otherSuffix = uuid().replaceAll('-', '');
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [otherCompanyId]);
    await insertCompany(client, otherCompanyId, otherSuffix);
    await client.query(
      `INSERT INTO public.branches
         (id, company_id, branch_code, branch_name, is_head_office, status)
       VALUES ($1, $2, $3, $4, true, 'ACTIVE')`,
      [otherBranchId, otherCompanyId, `OIB-${otherSuffix}`, `Other Branch ${otherSuffix}`]
    );
    await client.query(
      `INSERT INTO public.departments
         (id, company_id, branch_id, department_code, department_name)
       VALUES ($1, $2, $3, $4, $5)`,
      [otherDepartmentId, otherCompanyId, otherBranchId, `OID-${otherSuffix}`, `Other Department ${otherSuffix}`]
    );
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [fixture.companyId]);

    await assert.rejects(
      createEmployee(
        client,
        fixture,
        employeeData(fixture, { overrides: { departmentId: otherDepartmentId } })
      ),
      error => error.apiCode === 'INVALID_DEPARTMENT'
    );
    const employees = await client.query(
      `SELECT id FROM public.erp_parties
       WHERE company_id = $1 AND party_type = 'EMPLOYEE'`,
      [fixture.companyId]
    );
    assert.equal(employees.rowCount, 0);
  });
});

test('real PostgreSQL rejects a role from another company before creating an employee', async () => {
  await withFixture(async (client, fixture) => {
    const otherCompanyId = uuid();
    const otherRoleId = uuid();
    const otherSuffix = uuid().replaceAll('-', '');
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [otherCompanyId]);
    await insertCompany(client, otherCompanyId, otherSuffix);
    await client.query(
      `INSERT INTO public.roles
         (id, company_id, role_code, role_name, description, is_system_role, is_editable, status)
       VALUES ($1, $2, $3, $4, $5, false, true, 'ACTIVE')`,
      [
        otherRoleId,
        otherCompanyId,
        `OIR-${otherSuffix}`,
        `Other Role ${otherSuffix}`,
        'Cross-company employee integration fixture'
      ]
    );
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [fixture.companyId]);

    await assert.rejects(
      createEmployee(
        client,
        fixture,
        employeeData(fixture, { overrides: { roleIds: [otherRoleId] } })
      ),
      error => error.apiCode === 'INVALID_ROLE_ASSIGNMENT'
    );
    const employees = await client.query(
      `SELECT id FROM public.erp_parties
       WHERE company_id = $1 AND party_type = 'EMPLOYEE'`,
      [fixture.companyId]
    );
    assert.equal(employees.rowCount, 0);
  });
});

test('real PostgreSQL rolls back employee, user, and membership inserts when registration fails after insertion', async () => {
  await withFixture(async (client, fixture) => {
    const data = employeeData(fixture);
    await client.query('SAVEPOINT employee_registration');
    await assert.rejects(
      createEmployee(client, fixture, data, {
        ip: '127.0.0.1',
        get() {
          throw new Error('Injected audit failure after employee and account inserts.');
        }
      }),
      /Injected audit failure/
    );
    await client.query('ROLLBACK TO SAVEPOINT employee_registration');

    const persisted = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM public.erp_parties
         WHERE company_id = $1 AND code = $2) AS employees,
        (SELECT COUNT(*)::int FROM public.users
         WHERE LOWER(username) = LOWER($3) OR LOWER(email) = LOWER($4)) AS users,
        (SELECT COUNT(*)::int FROM public.company_memberships
         WHERE company_id = $1 AND employee_code = $2) AS memberships,
        (SELECT COUNT(*)::int
         FROM public.membership_roles mr
         JOIN public.company_memberships m
           ON m.company_id = mr.company_id AND m.id = mr.membership_id
         WHERE m.company_id = $1 AND m.employee_code = $2) AS membership_roles,
        (SELECT COUNT(*)::int FROM public.company_audit_logs
         WHERE company_id = $1 AND action_key = 'EMPLOYEE_CREATED'
           AND new_values->>'code' = $2) AS audit_logs
    `, [fixture.companyId, data.code, data.username, data.email]);
    assert.deepEqual(persisted.rows[0], {
      employees: 0,
      users: 0,
      memberships: 0,
      membership_roles: 0,
      audit_logs: 0
    });
  });
});

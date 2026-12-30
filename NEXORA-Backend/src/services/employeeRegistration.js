import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { logCompanyAudit } from '../middleware/companyAuth.js';
import { synchronizePartyDataStatus } from './partyData.js';

function invalidReference(message, code) {
  const error = new Error(message);
  error.status = 400;
  error.apiCode = code;
  throw error;
}

function registrationConflict(message, code) {
  const error = new Error(message);
  error.status = 409;
  error.apiCode = code;
  throw error;
}

function authorizationFailure(message, code) {
  const error = new Error(message);
  error.status = 403;
  error.apiCode = code;
  throw error;
}

export async function createCompanyEmployeeInTransaction(client, {
  companyId,
  actorMembershipId,
  data,
  req
}) {
  if (data.createLogin && !actorMembershipId) {
    authorizationFailure(
      'An authenticated company membership is required to create employee login access.',
      'COMPANY_MEMBERSHIP_REQUIRED'
    );
  }

  if (data.departmentId) {
    const department = await client.query(`
      SELECT 1
      FROM public.departments
      WHERE id = $1 AND company_id = $2 AND status = 'ACTIVE'
    `, [data.departmentId, companyId]);
    if (!department.rowCount) {
      invalidReference('Department does not belong to this company or is inactive.', 'INVALID_DEPARTMENT');
    }
  }

  if (data.branchId) {
    const branch = await client.query(`
      SELECT 1
      FROM public.branches
      WHERE id = $1 AND company_id = $2 AND status = 'ACTIVE'
    `, [data.branchId, companyId]);
    if (!branch.rowCount) {
      invalidReference('Branch does not belong to this company or is inactive.', 'INVALID_BRANCH');
    }
  }

  const roleIds = [...new Set(data.roleIds || [])];
  if (data.createLogin) {
    const roles = await client.query(`
      SELECT id
      FROM public.roles
      WHERE company_id = $1 AND status = 'ACTIVE' AND id = ANY($2::uuid[])
    `, [companyId, roleIds]);
    if (roles.rowCount !== roleIds.length) {
      invalidReference(
        'One or more roles do not belong to this company or are inactive.',
        'INVALID_ROLE_ASSIGNMENT'
      );
    }
  }

  if (data.email) {
    const duplicateEmail = await client.query(`
      SELECT 1
      FROM public.erp_parties
      WHERE company_id = $1 AND party_type = 'EMPLOYEE'
        AND LOWER(COALESCE(data->>'email', '')) = LOWER($2)
      LIMIT 1
    `, [companyId, data.email]);
    if (duplicateEmail.rowCount) {
      registrationConflict(
        'An employee with this email already exists in this company.',
        'EMPLOYEE_EMAIL_EXISTS'
      );
    }
  }

  let code = data.code?.trim();
  if (code) {
    const duplicate = await client.query(`
      SELECT 1
      FROM public.erp_parties
      WHERE company_id = $1 AND party_type = 'EMPLOYEE'
        AND UPPER(COALESCE(code, '')) = UPPER($2)
      LIMIT 1
    `, [companyId, code]);
    if (duplicate.rowCount) {
      registrationConflict(
        'An employee with this code already exists in this company.',
        'EMPLOYEE_CODE_EXISTS'
      );
    }
  } else {
    const max = await client.query(`
      SELECT COALESCE(MAX(NULLIF(REGEXP_REPLACE(code, '[^0-9]', '', 'g'), '')::bigint), 0)::bigint max_code
      FROM public.erp_parties
      WHERE company_id = $1 AND party_type = 'EMPLOYEE'
    `, [companyId]);
    let sequence = Number(max.rows[0].max_code || 0) + 1;
    do {
      code = `EMP-${String(sequence).padStart(5, '0')}`;
      const duplicate = await client.query(`
        SELECT 1
        FROM public.erp_parties
        WHERE company_id = $1 AND party_type = 'EMPLOYEE' AND code = $2
        LIMIT 1
      `, [companyId, code]);
      if (!duplicate.rowCount) break;
      sequence += 1;
    } while (true);
  }

  const name = data.fullName || data.name;
  const partyData = synchronizePartyDataStatus({
    ...data,
    name,
    fullName: name,
    phone: data.phone || data.mobilePhone || null,
    mobilePhone: data.mobilePhone || data.phone || null
  }, data.status);
  const created = await client.query(`
    INSERT INTO public.erp_parties (company_id, party_type, code, name, data, status)
    VALUES ($1, 'EMPLOYEE', $2, $3, $4::jsonb, $5)
    RETURNING id, company_id, party_type, code, name, data, status
  `, [companyId, code, name, JSON.stringify(partyData), data.status || 'ACTIVE']);
  const employeeId = created.rows[0].id;
  let account = null;

  if (data.createLogin) {
    const existingUser = await client.query(`
      SELECT id, status
      FROM public.users
      WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)
      LIMIT 1
    `, [data.username, data.email]);
    if (existingUser.rowCount) {
      registrationConflict(
        'This username or email already belongs to an account. Use its existing credentials or choose a new username and email.',
        'ACCOUNT_ALREADY_EXISTS'
      );
    }

    const passwordHash = await bcrypt.hash(data.password, 12);
    const userId = randomUUID();
    await client.query(`
      SELECT set_config('app.employee_registration_user_id', $1::text, true),
             set_config('app.employee_registration_employee_id', $2::text, true),
             set_config('app.employee_registration_actor_membership_id', $3::text, true)
    `, [userId, employeeId, actorMembershipId]);
    await client.query(`
      INSERT INTO public.users (
        id, username, email, password_hash, full_name, phone, status, password_changed_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', NOW())
    `, [
      userId,
      data.username,
      data.email.toLowerCase(),
      passwordHash,
      name,
      data.phone || data.mobilePhone || null
    ]);
    await client.query(`
      SELECT set_config('app.employee_registration_user_id', '', true),
             set_config('app.employee_registration_employee_id', '', true),
             set_config('app.employee_registration_actor_membership_id', '', true)
    `);
    const membership = await client.query(`
      INSERT INTO public.company_memberships (
        company_id, user_id, employee_id, employee_code, job_title,
        department_id, branch_id, status, joined_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'ACTIVE', NOW())
      ON CONFLICT (company_id, user_id) DO NOTHING
      RETURNING id
    `, [
      companyId,
      userId,
      employeeId,
      code,
      data.position || null,
      data.departmentId || null,
      data.branchId || null
    ]);
    if (!membership.rowCount) {
      registrationConflict(
        'A company membership already exists for this account.',
        'MEMBERSHIP_CONFLICT'
      );
    }
    const membershipId = membership.rows[0].id;
    for (const roleId of roleIds) {
      await client.query(`
        INSERT INTO public.membership_roles (
          company_id, membership_id, role_id, assigned_by_membership_id
        )
        VALUES ($1, $2, $3, $4)
        ON CONFLICT DO NOTHING
      `, [companyId, membershipId, roleId, actorMembershipId]);
    }
    account = { userId, membershipId, status: 'ACTIVE', roleIds };
  }

  await logCompanyAudit(client, {
    companyId,
    membershipId: actorMembershipId,
    actionKey: 'EMPLOYEE_CREATED',
    moduleKey: 'employee',
    entityType: 'erp_parties',
    entityId: employeeId,
    newValues: { code, name, status: data.status || 'ACTIVE', createLogin: Boolean(account) },
    req
  });

  return { employee: created.rows[0], account };
}

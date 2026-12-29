import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const pool = new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));

try {
  const [memberships, parties, docs] = await Promise.all([
    pool.query(`
      SELECT m.id AS membership_id, m.company_id, c.company_code, m.user_id,
             u.username, u.full_name, u.email, m.employee_code, m.job_title,
             m.department_id, d.department_name, m.status AS membership_status
      FROM public.company_memberships m
      JOIN public.companies c ON c.id = m.company_id
      JOIN public.users u ON u.id = m.user_id
      LEFT JOIN public.departments d ON d.id = m.department_id AND d.company_id = m.company_id
      ORDER BY c.company_code, m.employee_code NULLS LAST, u.full_name
    `),
    pool.query(`
      SELECT id, company_id, party_type, code, name, status, data
      FROM public.erp_parties
      WHERE party_type = 'EMPLOYEE'
      ORDER BY company_id, code NULLS LAST, name
    `),
    pool.query(`
      SELECT company_id, module_key, COUNT(*)::int AS cnt
      FROM public.erp_documents
      GROUP BY company_id, module_key
      ORDER BY company_id, module_key
    `)
  ]);

  console.log(JSON.stringify({
    company_memberships: memberships.rows,
    erp_parties_employees: parties.rows,
    erp_documents_summary: docs.rows
  }, null, 2));
} finally {
  await pool.end();
}
